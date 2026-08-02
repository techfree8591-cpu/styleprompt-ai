"""VisionProvider interface.

The backend isolates the AI provider behind this interface so OpenAI can be
swapped for Gemini or Claude without changing the mobile app or the API
contract. To add a provider: implement VisionProvider, register it in the
factory, and set the matching env var.

This module also owns the shared retry/backoff policy for transient provider
failures (429 rate limits, 5xx outages, network timeouts) so every provider
behaves identically: retry after 2s, then 5s, then 10s (max 3 retries), log
the exact response + HTTP status, and raise a friendly VisionError.
"""

import asyncio
import json
import logging
from abc import ABC, abstractmethod

from app.models.schemas import ComparisonResult, StyleAnalysis

# Retry policy. Order matters: after a transient failure the provider gets
# 2s, then 5s, then 10s to recover (max 3 retries, 4 total attempts).
RETRY_BACKOFF_SECONDS: tuple[float, ...] = (2.0, 5.0, 10.0)
MAX_RETRIES = len(RETRY_BACKOFF_SECONDS)

# HTTP statuses that are safe to retry with backoff.
RETRYABLE_STATUS_CODES = {408, 429, 500, 502, 503, 504}

# Machine-readable error codes returned to the client via the X-Error-Code
# response header so the UI can tell a retryable provider problem (429) apart
# from a user quota limit, an invalid API key, or a server outage.
ERROR_CODE_RATE_LIMIT = "provider_rate_limit"
ERROR_CODE_QUOTA_EXCEEDED = "quota_exceeded"
ERROR_CODE_INVALID_API_KEY = "invalid_api_key"
ERROR_CODE_NETWORK_TIMEOUT = "network_timeout"
ERROR_CODE_SERVER_ERROR = "server_error"
ERROR_CODE_PROVIDER_ERROR = "provider_error"
# Distinct code for the app's own daily free limit (not a provider problem).
ERROR_CODE_USER_RATE_LIMIT = "user_rate_limit"

# Human-readable category names used in log lines (stable for grep-ability).
_CATEGORY_BY_CODE = {
    ERROR_CODE_RATE_LIMIT: "rate_limit",
    ERROR_CODE_QUOTA_EXCEEDED: "quota_exceeded",
    ERROR_CODE_INVALID_API_KEY: "invalid_api_key",
    ERROR_CODE_NETWORK_TIMEOUT: "network_timeout",
    ERROR_CODE_SERVER_ERROR: "server_error",
    ERROR_CODE_PROVIDER_ERROR: "other",
}


def parse_json_object(content: str) -> dict:
    """Parse a JSON object from provider output.

    Tolerates markdown code fences and stray leading/trailing text by slicing
    from the first '{' to the last '}', so a slightly truncated response (the
    token cap can cut a long payload mid-stream) still parses cleanly. Note:
    if a truncation lands exactly after a complete inner object, the slice may
    return partial data (the trailing fields are dropped) rather than raising.
    """
    text = content.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if lines and lines[0].lstrip().startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        text = "\n".join(lines).strip()
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1 or end <= start:
        raise json.JSONDecodeError("No JSON object found in provider output", content, 0)
    return json.loads(text[start : end + 1])


def provider_status_code(exc: Exception) -> int | None:
    """Best-effort HTTP status from an SDK exception.

    Handles google-genai (`exc.code`), OpenAI (`exc.status_code`), and a
    fallback that searches the exception text for a known status number.
    Returns None for transport-level failures (no HTTP response).
    """
    for attr in ("code", "status_code", "status"):
        value = getattr(exc, attr, None)
        if isinstance(value, int):
            return value
    text = str(exc)
    for candidate in (429, 401, 403, 408, 500, 502, 503, 504, 400):
        if f" {candidate} " in f" {text} ":
            return candidate
    return None


def classify_provider_error(message: str, status_code: int | None) -> str:
    """Bucket a provider failure into a stable, machine-readable error code.

    Distinguishes the cases the UI and logs care about:
      - Rate limit (HTTP 429)
      - Quota exceeded (429/403 with a quota/resource_exhausted message)
      - Invalid API key (HTTP 401/403)
      - Network timeout (HTTP 408 or transport failure with a timeout message)
      - Server error (HTTP 5xx)
      - Everything else
    """
    low = (message or "").lower()
    if status_code == 429 or "rate limit" in low or "resource_exhausted" in low:
        if "quota" in low or "resource_exhausted" in low or "insufficient" in low:
            return ERROR_CODE_QUOTA_EXCEEDED
        return ERROR_CODE_RATE_LIMIT
    if status_code in (401, 403):
        return ERROR_CODE_INVALID_API_KEY
    if status_code is not None and status_code >= 500:
        return ERROR_CODE_SERVER_ERROR
    if status_code == 408:
        return ERROR_CODE_NETWORK_TIMEOUT
    if status_code is None:
        # Transport-level failure (no HTTP response): timeout or connectivity.
        if "timeout" in low or "timed out" in low or "connection" in low:
            return ERROR_CODE_NETWORK_TIMEOUT
        return ERROR_CODE_PROVIDER_ERROR
    return ERROR_CODE_PROVIDER_ERROR


def is_retryable(code: str, status_code: int | None) -> bool:
    """Whether a classified failure is transient and worth retrying."""
    return code in (
        ERROR_CODE_RATE_LIMIT,
        ERROR_CODE_QUOTA_EXCEEDED,
        ERROR_CODE_SERVER_ERROR,
        ERROR_CODE_NETWORK_TIMEOUT,
    ) and (status_code is None or status_code in RETRYABLE_STATUS_CODES)


def _response_status(status: int | None) -> int:
    """HTTP status to return after retries are exhausted."""
    if status is not None and 400 <= status < 600:
        return status
    # Transport-level failures have no HTTP status; surface as a server error.
    return 502


async def call_with_retry(
    make_call,
    *,
    provider_name: str,
    logger: logging.Logger,
    max_retries: int = MAX_RETRIES,
    backoff: tuple[float, ...] = RETRY_BACKOFF_SECONDS,
):
    """Run `make_call`, retrying transient provider failures with backoff.

    Retry schedule: 2s, 5s, 10s (up to `max_retries` retries). Every failure
    is logged with its category, HTTP status, attempt number, and the exact
    raw response text for debugging. When retries are exhausted a
    user-friendly VisionError is raised with the right status + error code.

    Non-retryable failures (bad key, invalid payload, ...) are logged and
    re-raised immediately without sleeping.
    """
    for attempt in range(max_retries + 1):
        try:
            return await make_call()
        except Exception as exc:  # network, rate limit, bad key, etc.
            raw = str(exc)
            status = provider_status_code(exc)
            code = classify_provider_error(raw, status)
            category = _CATEGORY_BY_CODE.get(code, "other")

            if is_retryable(code, status) and attempt < max_retries:
                wait = backoff[min(attempt, len(backoff) - 1)]
                logger.warning(
                    "Provider call failed; retrying with backoff",
                    extra={
                        "event": "provider_retry",
                        "provider": provider_name,
                        "category": category,
                        "status_code": status,
                        "attempt": attempt + 1,
                        "max_retries": max_retries + 1,
                        "delay_s": wait,
                        "response": raw[:1000],
                    },
                )
                await asyncio.sleep(wait)
                continue

            logger.error(
                "Provider call failed permanently",
                extra={
                    "event": "provider_error",
                    "provider": provider_name,
                    "category": category,
                    "status_code": status,
                    "attempt": attempt + 1,
                    "max_retries": max_retries + 1,
                    "response": raw,
                },
            )
            raise VisionError(
                friendly_provider_message(raw, status, code),
                status_code=_response_status(status),
                code=code,
            ) from exc


class VisionError(RuntimeError):
    """Raised when the provider fails or returns unusable output.

    `status_code` maps the failure to an HTTP status so routes can respond
    with the right code (429 for rate limits, 502 for provider outages).
    `code` is a machine-readable X-Error-Code the frontend uses to decide
    whether the error is retryable and how to word the message.
    """

    def __init__(
        self,
        message: str,
        *,
        status_code: int = 422,
        code: str | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code or classify_provider_error(message, status_code)


def friendly_provider_message(
    message: str,
    status_code: int | None = None,
    code: str | None = None,
) -> str:
    """Collapse a verbose provider error into a short, user-safe sentence."""
    code = code or classify_provider_error(message, status_code)
    if code == ERROR_CODE_RATE_LIMIT:
        return "The AI service is currently busy. Please try again in a few moments."
    if code == ERROR_CODE_QUOTA_EXCEEDED:
        return (
            "The AI service has reached its usage limit. "
            "Please try again in a few minutes."
        )
    if code == ERROR_CODE_INVALID_API_KEY:
        return (
            "The AI service rejected the request (authentication). "
            "Contact support if this persists."
        )
    if code == ERROR_CODE_SERVER_ERROR:
        return "The AI service is temporarily unavailable. Please try again in a moment."
    if code == ERROR_CODE_NETWORK_TIMEOUT:
        return "The AI service took too long to respond. Please try again."
    low = (message or "").lower()
    if status_code == 400 or "invalid_argument" in low or "schema" in low:
        return "The AI provider rejected the request payload. Please try again."
    # Keep the first sentence only — never dump multi-KB nested error objects.
    return message.split("\n")[0].strip()[:200] or "The AI provider returned an error."


class VisionProvider(ABC):
    """A multimodal model that extracts visual style from an image."""

    name: str = "base"

    @abstractmethod
    async def analyze_style(self, image_bytes: bytes, mime_type: str) -> StyleAnalysis:
        """Analyze the visual style of an image and return structured results."""

    @abstractmethod
    async def compare_styles(
        self,
        *,
        image_a: bytes | None,
        mime_a: str | None,
        image_b: bytes,
        mime_b: str,
        analysis_a: StyleAnalysis,
        analysis_b: StyleAnalysis,
    ) -> ComparisonResult:
        """Compare two analyzed styles; return similarity, dimensions, merged prompt.

        `image_a`/`mime_a` may be None when the reference style has no stored
        image (e.g. imported guest metadata) — the provider then compares using
        the analysis data alone.
        """
