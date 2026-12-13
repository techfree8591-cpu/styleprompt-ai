import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ImageGeneratorCard } from "./ImageGeneratorCard";
import type { StyleAnalysis } from "../types";

const { generateMock, limitsMock } = vi.hoisted(() => ({ generateMock: vi.fn(), limitsMock: vi.fn() }));
vi.mock("../lib/api", () => ({ generateStyledImage: generateMock, fetchLimits: limitsMock }));

const analysis: StyleAnalysis = {
  ai_provider: "gemini",
  style_name: "Neon Look",
  style_category: "Photography",
  style_summary: "s",
  confidence_score: 0.9,
  style_dna: {
    color_palette: ["#111111"], lighting: "soft", composition: "centered", camera: "85mm",
    textures: [], typography: "", visual_effects: [], mood: ["calm"], art_movement: "", design_language: "",
  },
  generated_prompt: "BASE PROMPT",
  negative_prompt: "blurry",
};

beforeEach(() => {
  vi.clearAllMocks();
  limitsMock.mockResolvedValue({ plan: "free", daily_limit: 15, used_today: 0, unlimited: false, generations_used: 0, generations_limit: 2 });
  generateMock.mockResolvedValue({
    image_base64: "aGVsbG8=",
    mime_type: "image/png",
    aspect_ratio: "16:9",
    applied_prompt: "BASE PROMPT",
    generations_remaining: 1,
  });
});

function renderCard() {
  return render(
    <MemoryRouter>
      <ImageGeneratorCard analysis={analysis} token="tok" />
    </MemoryRouter>,
  );
}

describe("ImageGeneratorCard", () => {
  it("submitting a subject calls the API and renders preview + Download", async () => {
    renderCard();
    await waitFor(() => screen.getByText(/2 \/ 2 left today/));

    fireEvent.change(screen.getByPlaceholderText(/Describe your subject/), {
      target: { value: "matte black perfume bottle" },
    });
    fireEvent.click(screen.getByRole("button", { name: "16:9" }));
    fireEvent.click(screen.getByRole("button", { name: /Generate Styled Image/ }));

    await waitFor(() => expect(generateMock).toHaveBeenCalled());
    const fd = generateMock.mock.calls[0][0] as FormData;
    expect(fd.get("subject_text")).toBe("matte black perfume bottle");
    expect(fd.get("aspect_ratio")).toBe("16:9");
    expect(fd.get("prompt")).toBe("BASE PROMPT");

    await waitFor(() => screen.getByRole("link", { name: "Download PNG" }));
    expect(screen.getByAltText("Generated with this style")).toBeTruthy();
  });

  it("shows Pro upgrade and disables generation when credits are 0", async () => {
    limitsMock.mockResolvedValue({ plan: "free", daily_limit: 15, used_today: 0, unlimited: false, generations_used: 2, generations_limit: 2 });
    renderCard();

    await waitFor(() => screen.getByText(/0 \/ 2 left today/));
    expect(screen.getByRole("link", { name: /Upgrade to Pro for Unlimited/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Generate Styled Image/ })).toBeNull();
  });
});
