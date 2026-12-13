import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PromptCard } from "../PromptCard";
import { ToastProvider } from "../../context/ToastContext";

function renderCard(modelPrompts?: Parameters<typeof PromptCard>[0]["modelPrompts"]) {
  return render(
    <ToastProvider>
      <PromptCard
        title="Generation prompt"
        text="UNIVERSAL PROMPT"
        modelPrompts={modelPrompts}
      />
    </ToastProvider>,
  );
}

describe("PromptCard model tabs", () => {
  it("switches between universal and model-specific prompts", () => {
    renderCard({
      midjourney: "MJ PROMPT --v 6.1 --style raw",
      flux: "FLUX PROMPT",
      ideogram: "IDEO PROMPT",
      gpt_image: "GPT PROMPT",
    });
    expect(screen.getByText("UNIVERSAL PROMPT")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Midjourney" }));
    expect(screen.getByText(/MJ PROMPT/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "GPT / Gemini" }));
    expect(screen.getByText("GPT PROMPT")).toBeTruthy();
  });

  it("renders no tabs for legacy analyses without model_prompts", () => {
    renderCard(null);
    expect(screen.queryByRole("button", { name: "Midjourney" })).toBeNull();
    expect(screen.getByText("UNIVERSAL PROMPT")).toBeTruthy();
  });
});
