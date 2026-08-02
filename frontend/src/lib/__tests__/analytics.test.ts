import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { failureReason, isAnalyticsEnabled, trackEvent } from "../analytics";

describe("analytics module", () => {
  beforeEach(() => {
    // Default: no measurement id configured (analytics disabled).
    vi.stubEnv("VITE_GA4_MEASUREMENT_ID", "");
    vi.stubEnv("VITE_ENABLE_ANALYTICS", "true");
    window.dataLayer = [];
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    delete window.gtag;
    delete window.dataLayer;
  });

  it("is disabled when no measurement id is configured", () => {
    expect(isAnalyticsEnabled()).toBe(false);
  });

  it("is enabled when a measurement id is configured", () => {
    vi.stubEnv("VITE_GA4_MEASUREMENT_ID", "G-TEST123");
    expect(isAnalyticsEnabled()).toBe(true);
  });

  it("can be force-disabled via the enable flag even with an id", () => {
    vi.stubEnv("VITE_GA4_MEASUREMENT_ID", "G-TEST123");
    vi.stubEnv("VITE_ENABLE_ANALYTICS", "false");
    expect(isAnalyticsEnabled()).toBe(false);
  });

  it("trackEvent is a no-op when analytics is disabled", () => {
    const gtag = vi.fn();
    window.gtag = gtag;
    trackEvent("analysis_success");
    expect(gtag).not.toHaveBeenCalled();
  });

  it("trackEvent forwards the event to gtag when enabled", () => {
    vi.stubEnv("VITE_GA4_MEASUREMENT_ID", "G-TEST123");
    trackEvent("analysis_success", { provider: "gemini" });
    // First event also initializes gtag (js + consent + config + event).
    expect(window.dataLayer?.length).toBeGreaterThan(0);
    const eventCalls = window.dataLayer!.filter((args) => args[0] === "event");
    expect(eventCalls).toHaveLength(1);
    expect(eventCalls[0][1]).toBe("analysis_success");
    expect((eventCalls[0][2] as Record<string, unknown>).provider).toBe("gemini");
  });

  it("strips sensitive keys before sending", () => {
    vi.stubEnv("VITE_GA4_MEASUREMENT_ID", "G-TEST123");
    trackEvent("test", {
      file: "photo.jpg",
      token: "secret",
      user_email: "a@b.c",
      safe_param: 42,
    });
    const eventCalls = window.dataLayer!.filter((args) => args[0] === "event");
    const params = eventCalls[0][2] as Record<string, unknown>;
    expect(params.file).toBeUndefined();
    expect(params.token).toBeUndefined();
    expect(params.user_email).toBeUndefined();
    expect(params.safe_param).toBe(42);
  });

  it("initializes gtag with consent mode denying ad features", () => {
    vi.stubEnv("VITE_GA4_MEASUREMENT_ID", "G-TEST123");
    trackEvent("guest_session");
    const consentCall = window.dataLayer!.find((args) => args[0] === "consent");
    expect(consentCall).toBeDefined();
    const settings = (consentCall![2] as Record<string, string>) ?? {};
    expect(settings.ad_storage).toBe("denied");
    expect(settings.ad_user_data).toBe("denied");
    expect(settings.ad_personalization).toBe("denied");
    expect(settings.analytics_storage).toBe("granted");
  });

  it("maps backend error codes to coarse failure reasons", () => {
    expect(failureReason("provider_rate_limit")).toBe("rate_limit");
    expect(failureReason("user_rate_limit")).toBe("daily_limit");
    expect(failureReason("quota_exceeded")).toBe("quota_exceeded");
    expect(failureReason("server_error")).toBe("server_error");
    expect(failureReason("provider_error")).toBe("server_error");
    expect(failureReason("network_timeout")).toBe("timeout");
    expect(failureReason("invalid_api_key")).toBe("invalid_key");
    expect(failureReason(undefined)).toBe("other");
    expect(failureReason("some_unknown")).toBe("other");
  });
});
