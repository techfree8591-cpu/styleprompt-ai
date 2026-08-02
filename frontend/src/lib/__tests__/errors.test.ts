import { describe, expect, it } from "vitest";
import { ApiError } from "../api";
import { friendlyErrorMessage } from "../errors";

describe("friendlyErrorMessage", () => {
  it("maps a provider rate limit to the busy message and marks it retryable", () => {
    const err = new ApiError(429, "provider busy", "provider_rate_limit");
    const out = friendlyErrorMessage(err, "Fallback");
    expect(out.message).toContain("currently busy");
    expect(out.retryable).toBe(true);
  });

  it("maps quota exceeded to the busy message and marks it retryable", () => {
    const out = friendlyErrorMessage(
      new ApiError(429, "quota", "quota_exceeded"),
      "Fallback",
    );
    expect(out.message).toContain("currently busy");
    expect(out.retryable).toBe(true);
  });

  it("passes through the daily-limit message and is NOT retryable", () => {
    const out = friendlyErrorMessage(
      new ApiError(429, "Daily free limit reached (15 analyses).", "user_rate_limit"),
      "Fallback",
    );
    expect(out.message).toContain("Daily free limit");
    expect(out.retryable).toBe(false);
  });

  it("maps a network timeout to a friendly timeout message", () => {
    const out = friendlyErrorMessage(
      new ApiError(0, "took too long", "network_timeout"),
      "Fallback",
    );
    expect(out.message).toContain("too long");
    expect(out.retryable).toBe(true);
  });

  it("maps a server error (5xx) to the busy message", () => {
    const out = friendlyErrorMessage(new ApiError(502, "boom", "server_error"), "Fallback");
    expect(out.message).toContain("currently busy");
    expect(out.retryable).toBe(true);
  });

  it("maps an invalid API key to a non-retryable message", () => {
    const out = friendlyErrorMessage(
      new ApiError(403, "bad key", "invalid_api_key"),
      "Fallback",
    );
    expect(out.retryable).toBe(false);
    expect(out.message).not.toContain("bad key");
  });

  it("maps a status-0 network error (no code) to a connectivity message", () => {
    const out = friendlyErrorMessage(new ApiError(0, "Network error"), "Fallback");
    expect(out.message).toContain("Couldn't reach the server");
    expect(out.retryable).toBe(true);
  });

  it("maps a generic 429 (no code) to the busy message", () => {
    const out = friendlyErrorMessage(new ApiError(429, "rate limited"), "Fallback");
    expect(out.message).toContain("currently busy");
    expect(out.retryable).toBe(true);
  });

  it("uses the fallback message for provider_error codes", () => {
    const out = friendlyErrorMessage(
      new ApiError(422, "Vision provider returned malformed JSON.", "provider_error"),
      "Comparison failed. Please try again.",
    );
    expect(out.message).toBe("Comparison failed. Please try again.");
    expect(out.retryable).toBe(true);
  });

  it("uses the fallback for unknown non-ApiError failures", () => {
    const out = friendlyErrorMessage(new Error("something exploded"), "Analysis failed.");
    expect(out.message).toBe("something exploded");
  });
});
