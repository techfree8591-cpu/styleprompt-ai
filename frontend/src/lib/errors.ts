import { ApiError } from "./api";

export interface FriendlyError {
  message: string;
  /** Whether retrying the request makes sense (provider busy vs daily limit). */
  retryable: boolean;
  code?: string;
}

/**
 * Map a failed AI call to a friendly, user-safe message.
 *
 * Distinguishes provider rate limits (retryable), the user's daily free limit
 * (not retryable), invalid API keys, network timeouts, and server outages via
 * the backend's machine-readable X-Error-Code.
 */
export function friendlyErrorMessage(err: unknown, fallbackMessage: string): FriendlyError {
  if (err instanceof ApiError) {
    switch (err.code) {
      case "provider_rate_limit":
      case "quota_exceeded":
      case "server_error":
        return {
          message: "The AI service is currently busy. Please try again in a few moments.",
          retryable: true,
          code: err.code,
        };
      case "network_timeout":
        return {
          message: "The AI service took too long to respond. Please try again.",
          retryable: true,
          code: err.code,
        };
      case "invalid_api_key":
        return {
          message: "The AI service is unavailable right now. Please try again later.",
          retryable: false,
          code: err.code,
        };
      case "user_rate_limit":
        // Backend detail is already friendly (daily free limit copy).
        return { message: err.message, retryable: false, code: err.code };
      case "provider_error":
        return { message: fallbackMessage, retryable: true, code: err.code };
    }
    if (err.status === 429) {
      return {
        message: "The AI service is currently busy. Please try again in a few moments.",
        retryable: true,
        code: err.code,
      };
    }
    if (err.status === 0) {
      return {
        message: "Couldn't reach the server. Check your connection and try again.",
        retryable: true,
      };
    }
    if (err.status >= 500) {
      return {
        message: "The AI service is currently busy. Please try again in a few moments.",
        retryable: true,
      };
    }
    if (err.status === 401 || err.status === 403) {
      return { message: err.message || "You need to sign in again.", retryable: false };
    }
  }
  const raw = err instanceof Error ? err.message : "";
  return { message: raw || fallbackMessage, retryable: true };
}
