import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HomePage } from "../HomePage";
import { ApiError } from "../../lib/api";
import type { StyleAnalysis } from "../../types";

const { analyzeImageMock, fetchLimitsMock, navigate } = vi.hoisted(() => ({
  analyzeImageMock: vi.fn(),
  fetchLimitsMock: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock("react-router-dom", () => ({ useNavigate: () => navigate }));

vi.mock("../../context/AuthContext", () => ({
  useAuth: () => ({ session: { access_token: "tok" } }),
}));

vi.mock("../../hooks/useLocalHistory", () => ({
  useLocalHistory: () => ({
    items: [],
    add: vi.fn(),
    get: () => undefined,
    clear: vi.fn(),
  }),
}));

vi.mock("../../i18n/I18nContext", () => {
  const map: Record<string, string> = {
    "home.analyzeStyle": "Analyze Style",
    "home.dailyLimitReached": "Daily limit reached",
  };
  return { useI18n: () => ({ t: (k: string) => map[k] ?? k, locale: "en", setLocale: vi.fn() }) };
});

vi.mock("../../lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/api")>();
  return { ...actual, analyzeImage: analyzeImageMock, fetchLimits: fetchLimitsMock };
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
  AnalysisLoader: () => <div data-testid="loader">Loading…</div>,
}));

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

beforeEach(() => {
  vi.clearAllMocks();
  fetchLimitsMock.mockResolvedValue({
    plan: "free",
    daily_limit: 15,
    used_today: 0,
    unlimited: false,
  });
});

describe("HomePage analysis reliability", () => {
  it("runs a successful analysis once and navigates to the results", async () => {
    analyzeImageMock.mockResolvedValue(analysis);
    render(<HomePage />);

    fireEvent.click(screen.getByRole("button", { name: "select-image" }));
    fireEvent.click(screen.getByRole("button", { name: /analyze style/i }));

    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/results/a1", expect.anything()));
    expect(analyzeImageMock).toHaveBeenCalledTimes(1);
  });

  it("shows a friendly busy message with a Retry button on provider 429 and preserves the image", async () => {
    analyzeImageMock.mockRejectedValue(new ApiError(429, "busy", "provider_rate_limit"));
    render(<HomePage />);

    fireEvent.click(screen.getByRole("button", { name: "select-image" }));
    fireEvent.click(screen.getByRole("button", { name: /analyze style/i }));

    expect(await screen.findByText(/currently busy/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /retry/i })).toBeTruthy();
    // The uploaded image is kept so a retry is a single click.
    expect(screen.getByTestId("has-image").textContent).toBe("yes");
  });

  it("maps a network timeout to a friendly message with a Retry button", async () => {
    analyzeImageMock.mockRejectedValue(new ApiError(0, "too long", "network_timeout"));
    render(<HomePage />);

    fireEvent.click(screen.getByRole("button", { name: "select-image" }));
    fireEvent.click(screen.getByRole("button", { name: /analyze style/i }));

    expect(await screen.findByText(/took too long/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /retry/i })).toBeTruthy();
  });

  it("Retry re-runs the failed analysis and recovers", async () => {
    analyzeImageMock
      .mockRejectedValueOnce(new ApiError(429, "busy", "provider_rate_limit"))
      .mockResolvedValueOnce(analysis);
    render(<HomePage />);

    fireEvent.click(screen.getByRole("button", { name: "select-image" }));
    fireEvent.click(screen.getByRole("button", { name: /analyze style/i }));
    await screen.findByText(/currently busy/i);

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/results/a1", expect.anything()));
    expect(analyzeImageMock).toHaveBeenCalledTimes(2);
  });

  it("shows a loader and never starts a second analysis while one is in flight", async () => {
    let resolveFn!: (a: StyleAnalysis) => void;
    analyzeImageMock.mockImplementation(
      () => new Promise<StyleAnalysis>((res) => { resolveFn = res; }),
    );
    render(<HomePage />);

    fireEvent.click(screen.getByRole("button", { name: "select-image" }));
    const btn = screen.getByRole("button", { name: /analyze style/i });
    fireEvent.click(btn);
    fireEvent.click(btn); // same-tick double click must be a no-op

    expect(await screen.findByTestId("loader")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /analyze style/i })).toBeNull();
    expect(analyzeImageMock).toHaveBeenCalledTimes(1);

    resolveFn(analysis);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/results/a1", expect.anything()));
    expect(analyzeImageMock).toHaveBeenCalledTimes(1);
  });
});
