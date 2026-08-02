import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ComparePage } from "../ComparePage";
import { ApiError } from "../../lib/api";
import type { HistoryItem, StyleAnalysis, StyleComparison } from "../../types";

const { compareImagesMock, compareWithSavedMock, fetchComparisonsMock, fetchHistoryMock, toastMock } =
  vi.hoisted(() => ({
    compareImagesMock: vi.fn(),
    compareWithSavedMock: vi.fn(),
    fetchComparisonsMock: vi.fn(),
    fetchHistoryMock: vi.fn(),
    toastMock: vi.fn(),
  }));

vi.mock("react-router-dom", () => ({ useNavigate: () => vi.fn() }));

vi.mock("../../context/AuthContext", () => ({
  useAuth: () => ({ session: { access_token: "tok" } }),
}));

vi.mock("../../context/ToastContext", () => ({ useToast: () => ({ toast: toastMock }) }));

vi.mock("../../i18n/I18nContext", () => {
  const map: Record<string, string> = { "compare.compareStyles": "Compare Styles" };
  return { useI18n: () => ({ t: (k: string) => map[k] ?? k, locale: "en", setLocale: vi.fn() }) };
});

vi.mock("../../lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/api")>();
  return {
    ...actual,
    compareImages: compareImagesMock,
    compareWithSaved: compareWithSavedMock,
    fetchComparisons: fetchComparisonsMock,
    fetchHistory: fetchHistoryMock,
  };
});

vi.mock("../../lib/image", () => ({
  compressImage: vi.fn(async (f: File) => f),
}));

vi.mock("../../components/UploadZone", () => ({
  UploadZone: (props: {
    image: File | null;
    onSelect: (f: File) => void;
    onClear: () => void;
    busy?: boolean;
  }) => (
    <div>
      <button
        type="button"
        onClick={() => props.onSelect(new File(["x"], "img.png", { type: "image/png" }))}
      >
        select-image
      </button>
      <button type="button" onClick={props.onClear}>
        clear-image
      </button>
      <span data-testid="has-image">{props.image ? "yes" : "no"}</span>
    </div>
  ),
}));

vi.mock("../../components/AnalysisLoader", () => ({
  AnalysisLoader: () => <div data-testid="loader" />,
}));

vi.mock("../../components/PromptCard", () => ({
  PromptCard: () => <div data-testid="prompt-card" />,
}));

const styleA: StyleAnalysis = {
  id: "a1",
  ai_provider: "gemini",
  style_name: "Style A",
  style_category: "Design",
  style_summary: "First style",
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
  generated_prompt: "prompt a",
  negative_prompt: "",
};

const styleB: StyleAnalysis = { ...styleA, id: "a2", style_name: "Style B" };

const comparison: StyleComparison = {
  id: "c1",
  ai_provider: "gemini",
  style_a: styleA,
  style_b: styleB,
  similarity_score: 72,
  dimensions: [],
  ai_summary: "Both share a bold palette.",
  merged_prompt: "merged prompt",
  negative_prompt: "",
};

const savedItem: HistoryItem = {
  id: "s1",
  style_name: "Saved Style",
  style_category: "Design",
  style_summary: "A saved style",
  ai_provider: "gemini",
  favorite: false,
  created_at: new Date().toISOString(),
};

beforeEach(() => {
  vi.clearAllMocks();
  fetchComparisonsMock.mockResolvedValue([]);
  fetchHistoryMock.mockResolvedValue([]);
});

describe("ComparePage reliability", () => {
  it("shows a friendly busy error with Retry on provider 429 and preserves both uploads", async () => {
    compareImagesMock.mockRejectedValue(new ApiError(429, "busy", "provider_rate_limit"));
    render(<ComparePage />);

    const pickers = await screen.findAllByRole("button", { name: "select-image" });
    expect(pickers.length).toBe(2);
    fireEvent.click(pickers[0]);
    fireEvent.click(pickers[1]);
    fireEvent.click(screen.getByRole("button", { name: /compare styles/i }));

    expect(await screen.findByText(/currently busy/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /retry/i })).toBeTruthy();
    // Both uploads are kept so a retry is a single click.
    for (const el of screen.getAllByTestId("has-image")) expect(el.textContent).toBe("yes");
  });

  it("Retry re-runs the failed comparison and renders the result", async () => {
    compareImagesMock
      .mockRejectedValueOnce(new ApiError(429, "busy", "provider_rate_limit"))
      .mockResolvedValueOnce(comparison);
    render(<ComparePage />);

    const pickers = await screen.findAllByRole("button", { name: "select-image" });
    fireEvent.click(pickers[0]);
    fireEvent.click(pickers[1]);
    fireEvent.click(screen.getByRole("button", { name: /compare styles/i }));
    await screen.findByText(/currently busy/i);

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByText("compare.comparisonComplete")).toBeTruthy();
    expect(compareImagesMock).toHaveBeenCalledTimes(2);
    expect(toastMock).toHaveBeenCalledWith("compare.comparisonCompleteToast");
  });

  it("shows a loader and never starts a second comparison while one is in flight", async () => {
    let resolveFn!: (c: StyleComparison) => void;
    compareImagesMock.mockImplementation(
      () => new Promise<StyleComparison>((res) => { resolveFn = res; }),
    );
    render(<ComparePage />);

    const pickers = await screen.findAllByRole("button", { name: "select-image" });
    fireEvent.click(pickers[0]);
    fireEvent.click(pickers[1]);
    fireEvent.click(screen.getByRole("button", { name: /compare styles/i }));

    expect(await screen.findByTestId("loader")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /compare styles/i })).toBeNull();
    expect(compareImagesMock).toHaveBeenCalledTimes(1);

    resolveFn(comparison);
    await screen.findByText("compare.comparisonComplete");
    expect(compareImagesMock).toHaveBeenCalledTimes(1);
  });

  it("compares an upload against a saved style via compareWithSaved", async () => {
    fetchHistoryMock.mockResolvedValue([savedItem]);
    compareWithSavedMock.mockResolvedValue(comparison);
    render(<ComparePage />);

    const pickers = await screen.findAllByRole("button", { name: "select-image" });
    fireEvent.click(pickers[0]);
    fireEvent.click(screen.getByRole("button", { name: "compare.imageVsSaved" }));

    const option = await screen.findByRole("option");
    fireEvent.click(option);
    fireEvent.click(screen.getByRole("button", { name: /compare styles/i }));

    expect(await screen.findByText("compare.comparisonComplete")).toBeTruthy();
    expect(compareWithSavedMock).toHaveBeenCalledTimes(1);
    expect(compareWithSavedMock.mock.calls[0][1]).toBe("s1");
  });
});
