import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StyleTunerCard } from "./StyleTunerCard";
import type { StyleAnalysis } from "../types";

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
};

describe("StyleTunerCard", () => {
  it("calls onChange with tuned prompts on slider move, Reset restores null", async () => {
    const onChange = vi.fn();
    render(<StyleTunerCard analysis={analysis} onChange={onChange} />);

    await waitFor(() => expect(onChange).toHaveBeenCalledWith(null));

    fireEvent.change(screen.getByLabelText("Lighting Contrast"), { target: { value: "90" } });
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ isTuned: true }),
      ),
    );
    const tuned = onChange.mock.lastCall?.[0];
    expect(tuned.universal).toContain("dramatic high-contrast");

    fireEvent.click(screen.getByRole("button", { name: "Reset to Original" }));
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(null));
  });
});
