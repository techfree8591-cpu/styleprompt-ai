import { describe, expect, it } from "vitest";
import { DEFAULT_SLIDERS, REMIX_PRESETS, tunePrompts } from "../styleRemix";
import type { StyleAnalysis } from "../../types";

const analysis: StyleAnalysis = {
  ai_provider: "gemini",
  style_name: "Moody Portrait",
  style_category: "Photography",
  style_summary: "s",
  confidence_score: 0.9,
  style_dna: {
    color_palette: ["#880000"], lighting: "red rim", composition: "close-up", camera: "85mm",
    textures: ["grain"], typography: "", visual_effects: [], mood: ["dark"], art_movement: "", design_language: "",
  },
  generated_prompt: "UNIVERSAL BASE",
  negative_prompt: "blurry",
  model_prompts: {
    midjourney: "MJ BASE --v 6.1 --style raw",
    flux: "FLUX BASE",
    ideogram: "IDEO BASE",
    gpt_image: "GPT BASE",
  },
};

describe("tunePrompts", () => {
  it("returns originals at defaults with no remix", () => {
    const out = tunePrompts(analysis, DEFAULT_SLIDERS, null, 0);
    expect(out.isTuned).toBe(false);
    expect(out.universal).toBe("UNIVERSAL BASE");
    expect(out.modelPrompts.midjourney).toBe("MJ BASE --v 6.1 --style raw");
  });

  it("adds dramatic contrast cues at lightingContrast 90", () => {
    const out = tunePrompts(analysis, { ...DEFAULT_SLIDERS, lightingContrast: 90 }, null, 0);
    expect(out.isTuned).toBe(true);
    expect(out.universal).toContain("dramatic high-contrast lighting");
    expect(out.modelPrompts.flux).toContain("dramatic high-contrast lighting");
  });

  it("blends remix 70/30 and keeps Midjourney flags at the end", () => {
    const out = tunePrompts(analysis, DEFAULT_SLIDERS, REMIX_PRESETS[0], 30);
    expect(out.universal).toContain("70% Moody Portrait + 30% Cyberpunk Neon");
    expect(out.universal).toContain("#00e5ff");
    expect(out.modelPrompts.midjourney.endsWith("--v 6.1 --style raw")).toBe(true);
    expect(out.modelPrompts.midjourney).toContain("Cyberpunk Neon");
  });
});
