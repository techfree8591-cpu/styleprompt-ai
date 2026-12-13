import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BatchCampaignCard } from "./BatchCampaignCard";
import { ToastProvider } from "../context/ToastContext";
import type { StyleAnalysis } from "../types";

const { generateMock } = vi.hoisted(() => ({ generateMock: vi.fn() }));
vi.mock("../lib/api", () => ({ generateBatchCampaign: generateMock }));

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

const writeText = vi.fn(async () => undefined);

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(navigator, { clipboard: { writeText } });
  generateMock.mockResolvedValue({
    style_name: "Neon Look",
    target_model: "universal",
    assets: [
      { subject: "tumbler", prompt: "tumbler: BASE PROMPT", negative_prompt: "blurry" },
      { subject: "banner", prompt: "banner: BASE PROMPT", negative_prompt: "blurry" },
    ],
  });
});

describe("BatchCampaignCard", () => {
  it("preset fills subjects, generate renders assets, Copy All copies", async () => {
    render(
      <ToastProvider>
        <BatchCampaignCard analysis={analysis} />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "E-Commerce Product Set" }));
    expect(
      (screen.getByPlaceholderText(/matte black coffee tumbler/) as HTMLTextAreaElement).value,
    ).toContain("matte black product bottle");

    fireEvent.click(screen.getByRole("button", { name: /Generate Campaign Prompts/ }));
    await waitFor(() => expect(generateMock).toHaveBeenCalled());
    expect(generateMock.mock.calls[0][0].subjects).toHaveLength(3);
    expect(generateMock.mock.calls[0][0].target_model).toBe("universal");

    await waitFor(() => screen.getByText(/tumbler: BASE PROMPT/));
    fireEvent.click(screen.getByRole("button", { name: /Copy All Prompts/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining("banner: BASE PROMPT")));
  });
});
