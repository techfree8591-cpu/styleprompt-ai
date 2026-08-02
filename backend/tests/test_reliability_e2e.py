"""End-to-end reliability tests through the full HTTP stack.

These wire the real GeminiVisionProvider to a flaky fake client so the shared
retry/backoff path (`call_with_retry`) is exercised end to end through
POST /api/analyze and POST /api/compare — including the X-Error-Code header,
friendly messages, and persistence guarantees (no duplicate rows).
"""

from typing import Any

from app.api import deps
from app.main import app
from app.providers.gemini_provider import GeminiVisionProvider
from tests.conftest import SAMPLE_ANALYSIS, SAMPLE_COMPARISON, make_token, png_bytes


class _ProviderError(Exception):
    """google-genai style exception with an integer `.code`."""

    def __init__(self, code: int, message: str) -> None:
        super().__init__(message)
        self.code = code


class _NetworkError(Exception):
    """Transport-level failure — no HTTP status."""


class _FakeResponse:
    def __init__(self, text: str) -> None:
        self.text = text


class _FakeModels:
    def __init__(self, responses: list[tuple[str, Any]]) -> None:
        # Each item: ("ok", text) | ("fail", exception), consumed in order.
        self._responses = list(responses)
        self.calls = 0

    async def generate_content(self, **kwargs):  # noqa: ANN001, ANN003
        self.calls += 1
        if not self._responses:
            raise _ProviderError(429, "429 rate limited")
        kind, payload = self._responses.pop(0)
        if kind == "fail":
            raise payload
        return _FakeResponse(payload)


class _FakeClient:
    def __init__(self, responses: list[tuple[str, Any]]) -> None:
        self.aio = _FakeAio(responses)


class _FakeAio:
    def __init__(self, responses: list[tuple[str, Any]]) -> None:
        self.models = _FakeModels(responses)


def _headers(user: str = "user-123") -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token(user)}"}


def _ok(text: str) -> tuple[str, Any]:
    return ("ok", text)


def _fail(exc: Exception) -> tuple[str, Any]:
    return ("fail", exc)


async def _noop_sleep(_: float) -> None:
    return None


def _use_flaky_provider(monkeypatch, responses: list[tuple[str, Any]]) -> _FakeModels:
    """Override get_provider with a real Gemini provider on a flaky client."""
    monkeypatch.setattr("app.providers.base.asyncio.sleep", _noop_sleep)
    provider = GeminiVisionProvider(api_key="test-key", model="gemini-2.5-flash")
    provider._client = _FakeClient(responses)  # type: ignore[assignment]
    app.dependency_overrides[deps.get_provider] = lambda: provider
    return provider._client.aio.models  # type: ignore[no-any-return]


# ------------------------- HTTP 429 with automatic retry -------------------------


def test_analyze_retries_429_then_succeeds(client, monkeypatch) -> None:
    """A provider 429 is retried (2s/5s/10s) and the request succeeds — once."""
    models = _use_flaky_provider(
        monkeypatch,
        [
            _fail(_ProviderError(429, "429 RESOURCE_EXHAUSTED, retry later")),
            _fail(_ProviderError(429, "429 RESOURCE_EXHAUSTED, retry later")),
            _ok(SAMPLE_ANALYSIS.model_dump_json()),
        ],
    )
    resp = client.post(
        "/api/analyze",
        files={"file": ("ref.png", png_bytes(), "image/png")},
        headers=_headers(),
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["style_name"] == "Cyberpunk Poster"
    assert body["id"]
    # 2 failed attempts + 1 success, then the client stops.
    assert models.calls == 3
    # Exactly one analysis row persisted — no duplicates from the retries.
    history = client.get("/api/history", headers=_headers())
    assert history.status_code == 200
    assert len(history.json()) == 1


def test_analyze_429_exhausted_returns_friendly_busy(client, monkeypatch) -> None:
    """Persistent 429 exhausts all retries: friendly busy message + retryable code."""
    models = _use_flaky_provider(
        monkeypatch,
        [_fail(_ProviderError(429, "429 quota exceeded"))] * 4,
    )
    resp = client.post(
        "/api/analyze",
        files={"file": ("ref.png", png_bytes(), "image/png")},
        headers=_headers(),
    )
    assert resp.status_code == 429
    assert resp.headers.get("X-Error-Code") == "quota_exceeded"
    assert "usage limit" in resp.json()["detail"].lower()
    # 1 attempt + 3 retries, then it stops (no infinite loop).
    assert models.calls == 4
    # Nothing persisted on failure.
    history = client.get("/api/history", headers=_headers())
    assert history.status_code == 200
    assert history.json() == []


def test_analyze_network_timeout_maps_to_502(client, monkeypatch) -> None:
    """A transport-level timeout is retried, then surfaces as a server error."""
    models = _use_flaky_provider(
        monkeypatch,
        [_fail(_NetworkError("connection reset by peer"))] * 4,
    )
    resp = client.post(
        "/api/analyze",
        files={"file": ("ref.png", png_bytes(), "image/png")},
        headers=_headers(),
    )
    assert resp.status_code == 502
    assert resp.headers.get("X-Error-Code") == "network_timeout"
    assert "too long" in resp.json()["detail"].lower()
    assert models.calls == 4


def test_analyze_invalid_key_fails_fast(client, monkeypatch) -> None:
    """An invalid API key must NOT be retried — single call, auth error code."""
    models = _use_flaky_provider(
        monkeypatch,
        [_fail(_ProviderError(403, "403 PERMISSION_DENIED: API key not valid"))] * 4,
    )
    resp = client.post(
        "/api/analyze",
        files={"file": ("ref.png", png_bytes(), "image/png")},
        headers=_headers(),
    )
    assert resp.status_code == 403
    assert resp.headers.get("X-Error-Code") == "invalid_api_key"
    assert models.calls == 1


# ------------------------- Compare Styles flow with retries -------------------------


def test_compare_retries_transient_failures_then_succeeds(client, monkeypatch) -> None:
    """The compare flow retries a transient failure and persists no duplicates."""
    models = _use_flaky_provider(
        monkeypatch,
        [
            _fail(_ProviderError(429, "429 rate limited")),  # analyze A fails once
            _ok(SAMPLE_ANALYSIS.model_dump_json()),  # analyze A retry
            _ok(SAMPLE_ANALYSIS.model_dump_json()),  # analyze B
            _ok(SAMPLE_COMPARISON.model_dump_json()),  # compare step
        ],
    )
    resp = client.post(
        "/api/compare",
        files={
            "file_a": ("a.png", png_bytes(), "image/png"),
            "file_b": ("b.png", png_bytes(), "image/png"),
        },
        headers=_headers(),
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["similarity_score"] == 42.0
    assert body["id"]
    # 1 failed + 1 retry (analyze A) + analyze B + compare = 4 provider calls.
    assert models.calls == 4

    # Exactly two analyses and one comparison — retries never duplicate rows.
    history = client.get("/api/history", headers=_headers())
    assert history.status_code == 200
    assert len(history.json()) == 2
    comparisons = client.get("/api/comparisons", headers=_headers())
    assert comparisons.status_code == 200
    assert len(comparisons.json()) == 1
