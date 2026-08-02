/**
 * Minimal, privacy-respecting Google Analytics 4 integration.
 *
 * Tracks anonymous product-usage events ONLY. By design this module never
 * sends image contents, file names, prompt text, auth tokens, emails, or any
 * other personal data, and never sets a GA4 `user_id` (GA4 uses its own
 * random client id).
 *
 * Privacy defaults:
 *  - Consent Mode denies all ad features (`ad_storage`, `ad_user_data`,
 *    `ad_personalization`) — analytics storage is the only thing granted.
 *  - Google signals / ad personalization are disabled at the config level.
 *  - A defensive blocklist drops known-sensitive param keys before send.
 *
 * Enabling / disabling:
 *  - Fully disabled unless `VITE_GA4_MEASUREMENT_ID` is set at build time.
 *  - Set `VITE_ENABLE_ANALYTICS=false` (or `0`) to force-disable even when a
 *    measurement id is configured.
 */

type GtagArgs = unknown[];

declare global {
  interface Window {
    dataLayer?: GtagArgs[];
    gtag?: (...args: GtagArgs) => void;
  }
}

/** Lazily read env so tests can stub them with vi.stubEnv. */
function measurementId(): string | undefined {
  return import.meta.env.VITE_GA4_MEASUREMENT_ID as string | undefined;
}

function enableFlag(): string | undefined {
  return import.meta.env.VITE_ENABLE_ANALYTICS as string | undefined;
}

/** Whether GA4 tracking is turned on for this build. */
export function isAnalyticsEnabled(): boolean {
  const flag = enableFlag();
  if (flag === "false" || flag === "0") return false;
  return Boolean(measurementId());
}

/**
 * Inject the gtag.js snippet once. No-op unless analytics is enabled.
 *
 * Initialized state is derived from `window.gtag` presence rather than a
 * module flag so the loader stays idempotent per page session (and tests can
 * reset it simply by deleting `window.gtag`).
 */
function loadGtag(): void {
  if (!isAnalyticsEnabled() || typeof window === "undefined") return;
  if (typeof window.gtag === "function") return;
  const id = measurementId();
  if (!id) return;

  window.dataLayer = window.dataLayer || [];
  window.gtag = (...args: GtagArgs) => {
    window.dataLayer!.push(args);
  };

  // Consent Mode first (per the official GA4 snippet): deny everything except
  // first-party analytics storage, then initialize and configure.
  window.gtag("consent", "default", {
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
    analytics_storage: "granted",
  });
  window.gtag("js", new Date());

  window.gtag("config", id, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(script);
}

export type AnalyticsParams = Record<string, string | number | boolean | null | undefined>;

/** Param keys that must never reach GA4 (defensive; call sites shouldn't pass them). */
const SENSITIVE_KEYS = new Set([
  "user_id",
  "user_email",
  "email",
  "token",
  "access_token",
  "file",
  "file_name",
  "image",
  "image_url",
  "prompt",
  "content",
  "password",
  "cookie",
]);

/**
 * Send an anonymous product-usage event. A no-op when analytics is disabled,
 * so this is safe to call from any UI path unconditionally.
 */
export function trackEvent(name: string, params?: AnalyticsParams): void {
  if (!isAnalyticsEnabled()) return;
  loadGtag();
  const safe: AnalyticsParams = {};
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (!SENSITIVE_KEYS.has(key)) safe[key] = value;
    }
  }
  window.gtag?.("event", name, safe);
}

/** Map a backend error code to a coarse, analytics-safe failure reason. */
export function failureReason(code?: string): string {
  switch (code) {
    case "provider_rate_limit":
      return "rate_limit";
    case "user_rate_limit":
      return "daily_limit";
    case "quota_exceeded":
      return "quota_exceeded";
    case "server_error":
    case "provider_error":
      return "server_error";
    case "network_timeout":
      return "timeout";
    case "invalid_api_key":
      return "invalid_key";
    default:
      return "other";
  }
}
