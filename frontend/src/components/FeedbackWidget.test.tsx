import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FeedbackWidget } from "./FeedbackWidget";
import { ToastProvider } from "../context/ToastContext";

const { submitMock } = vi.hoisted(() => ({ submitMock: vi.fn() }));
vi.mock("../lib/api", () => ({ submitFeedback: submitMock }));

beforeEach(() => {
  vi.clearAllMocks();
  submitMock.mockResolvedValue(undefined);
});

describe("FeedbackWidget", () => {
  it("opens modal, requires answers, submits payload", async () => {
    render(
      <ToastProvider>
        <FeedbackWidget />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Give Feedback/ }));
    expect(screen.getByRole("dialog", { name: "Give feedback" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "4" }));
    fireEvent.click(screen.getByRole("button", { name: "Batch Campaign" }));
    fireEvent.click(screen.getByRole("button", { name: "Maybe" }));
    fireEvent.click(screen.getByRole("button", { name: /Send Feedback/ }));

    await waitFor(() => expect(submitMock).toHaveBeenCalled());
    expect(submitMock.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        clarity_score: 4,
        favorite_feature: "batch_campaign",
        would_pay_pro: "maybe",
      }),
    );
  });
});
