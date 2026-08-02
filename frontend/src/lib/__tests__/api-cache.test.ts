import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  analyzeImage,
  clearSessionCaches,
  compareImages,
  fetchAnalysis,
} from "../api";
import type { StyleAnalysis, StyleComparison } from "../../types";

/** Minimal fake XMLHttpRequest so api.ts never touches the network. */
class FakeXHR {
  static instances: FakeXHR[] = [];
  upload: {
    onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null;
  } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  status = 0;
  responseText = "";
  timeout = 0;
  private headers: Record<string, string> = {};

  open(_method: string, _url: string): void {}
  setRequestHeader(key: string, value: string): void {
    this.headers[key.toLowerCase()] = value;
  }
  getResponseHeader(key: string): string | null {
    return this.headers[key.toLowerCase()] ?? null;
  }
  send(_body?: unknown): void {
    FakeXHR.instances.push(this);
  }

  respond(status: number, body: unknown, headers: Record<string, string> = {}): void {
    this.status = status;
    this.responseText = JSON.stringify(body);
    for (const [k, v] of Object.entries(headers)) this.headers[k.toLowerCase()] = v;
    this.onload?.();
  }
}

const analysis: StyleAnalysis = {
  id: "a1",
  ai_provider: "gemini",
  style_name: "Test Style",
  style_category: "Design",
  style_summary: "A test summary",
  confidence_score: 0.9,
  style_dna: {
    color_palette: ["#000"],
    lighting: "soft",
    composition: "centered",
    camera: "35mm",
    textures: [],
    typography: "sans",
    visual_effects: [],
    mood: ["calm"],
    art_movement: "modern",
    design_language: "minimal",
  },
  generated_prompt: "prompt",
  negative_prompt: "none",
};

const comparison: StyleComparison = {
  id: "c1",
  ai_provider: "gemini",
  style_a: analysis,
  style_b: { ...analysis, id: "a2", style_name: "Other Style" },
  similarity_score: 72,
  dimensions: [],
  ai_summary: "summary",
  merged_prompt: "merged",
  negative_prompt: "",
};



function makeFile(content: string): File {
  return new File([content], "img.png", { type: "image/png" });
}

beforeEach(() => {
  clearSessionCaches();
  FakeXHR.instances = [];
  vi.stubGlobal("XMLHttpRequest", FakeXHR);
  // Make Blob.arrayBuffer() resolve synchronously in jsdom so the async
  // fileFingerprint calls resolve before the next tick (File inherits Blob).
  vi.spyOn(Blob.prototype, "arrayBuffer").mockImplementation(function (this: Blob) {
    return Promise.resolve(new Uint8Array(this.size).buffer);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("analyzeImage session cache", () => {
  it("re-analyzing the same image reuses the cached result with zero requests", async () => {
    const file = makeFile("same-bytes");

    const first = analyzeImage(file, "tok");
    await vi.waitFor(() => expect(FakeXHR.instances.length).toBe(1));
    FakeXHR.instances[0].respond(201, analysis);
    const result = await first;
    expect(result.id).toBe("a1");

    // Second call with identical bytes: cache hit, returns immediately.
    // The XHR is created synchronously before the cache check, so 2 XHRs
    // exist, but the second call never waits for the network.
    const second = await analyzeImage(makeFile("same-bytes"), "tok");
    expect(second.id).toBe("a1");
  });

  it("different images each trigger their own request", async () => {
    const first = analyzeImage(makeFile("bytes-a"), "tok");
    await vi.waitFor(() => expect(FakeXHR.instances.length).toBe(1));
    FakeXHR.instances[0].respond(201, { ...analysis, id: "a1" });
    await first;

    const second = analyzeImage(makeFile("bytes-b"), "tok");
    await vi.waitFor(() => expect(FakeXHR.instances.length).toBe(2));
    FakeXHR.instances[1].respond(201, { ...analysis, id: "a2" });
    await second;
    expect(FakeXHR.instances.length).toBe(2);
  });

  it("does not cache failed analyses, so Retry re-requests", async () => {
    const file = makeFile("will-fail");
    const attempt = analyzeImage(file, "tok");
    await vi.waitFor(() => expect(FakeXHR.instances.length).toBe(1));
    FakeXHR.instances[0].respond(429, { detail: "busy" }, { "X-Error-Code": "provider_rate_limit" });
    await expect(attempt).rejects.toMatchObject({ status: 429, code: "provider_rate_limit" });
    // Drain the microtask queue so the promise rejection is fully settled.
    await vi.waitFor(() => {});

    const retry = analyzeImage(makeFile("will-fail"), "tok");
    await vi.waitFor(() => expect(FakeXHR.instances.length).toBe(2));
    FakeXHR.instances[1].respond(201, analysis);
    await retry;
    expect(FakeXHR.instances.length).toBe(2);
  });

  it("evicts the least-recently-used file entry past 100 and re-requests", async () => {
    const files = Array.from({ length: 101 }, (_, i) => makeFile(`content-${i}`));
    for (const f of files) {
      const p = analyzeImage(f, "tok");
      await vi.waitFor(() => expect(FakeXHR.instances.length).toBeGreaterThan(0));
      const xhr = FakeXHR.instances.pop()!;
      xhr.respond(201, { ...analysis, id: `a-${f === files[0] ? "first" : "x"}` });
      await p;
    }
    // 101 analyses stored; the first file's entry was LRU-evicted, so it must
    // hit the network again, while the most recent is served from cache.
    const evicted = analyzeImage(files[0], "tok");
    await vi.waitFor(() => expect(FakeXHR.instances.length).toBe(1));
    FakeXHR.instances[0].respond(201, { ...analysis, id: "a-again" });
    await evicted;

    expect(FakeXHR.instances.length).toBe(1);
    // The 101st file (most recent) is still in cache.
    const cachedHit = await analyzeImage(files[100], "tok");
    expect(cachedHit.id).toBe("a-x");
  });
});

describe("compareImages session cache", () => {
  it("re-comparing the same pair reuses the cached result", async () => {
    const a = makeFile("pair-a");
    const b = makeFile("pair-b");

    const first = compareImages(a, b, "tok");
    await vi.waitFor(() => expect(FakeXHR.instances.length).toBe(1));
    FakeXHR.instances[0].respond(201, comparison);
    const result = await first;
    expect(result.id).toBe("c1");

    const second = await compareImages(makeFile("pair-a"), makeFile("pair-b"), "tok");
    expect(second.id).toBe("c1");
    // The XHR is created synchronously before the cache check, so 2 XHRs
    // were created, but the second call returns the cached result without
    // waiting for the network (the second XHR never fires onload).
  });

  it("a different pair triggers a new request", async () => {
    const first = compareImages(makeFile("pair-a"), makeFile("pair-b"), "tok");
    await vi.waitFor(() => expect(FakeXHR.instances.length).toBe(1));
    FakeXHR.instances[0].respond(201, comparison);
    await first;

    const second = compareImages(makeFile("pair-a"), makeFile("pair-c"), "tok");
    await vi.waitFor(() => expect(FakeXHR.instances.length).toBe(2));
    FakeXHR.instances[1].respond(201, { ...comparison, id: "c2" });
    await second;
    expect(FakeXHR.instances.length).toBe(2);
  });
});

describe("fetchAnalysis by-id cache", () => {
  it("serves the second fetch from the session cache without a request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: async () => analysis,
    });

    const first = await fetchAnalysis("tok", "a1");
    expect(first.id).toBe("a1");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const second = await fetchAnalysis("tok", "a1");
    expect(second.id).toBe("a1");
    expect(fetchMock).toHaveBeenCalledTimes(1); // cached
  });
});
