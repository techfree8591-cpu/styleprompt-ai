"""Tests for the Gemini vision provider and the provider factory."""

import json

import pytest

from app.core.config import Settings
from app.models.schemas import StyleAnalysis
from app.providers.base import VisionError
from app.providers.factory import create_vision_provider
from app.providers.gemini_provider import GeminiVisionProvider
from app.providers.openai_provider import OpenAIVisionProvider
from tests.conftest import SAMPLE_ANALYSIS


class FakeResponse:
    def __init__(self, text: str) -> None:
        self.text = text


class FakeModels:
    def __init__(self, text: str) -> None:
        self._text = text

    async def generate_content(self, **kwargs):  # noqa: ANN001, ANN003
        return FakeResponse(self._text)


class FakeAio:
    def __init__(self, text: str) -> None:
        self.models = FakeModels(text)


class FakeClient:
    def __init__(self, text: str) -> None:
        self.aio = FakeAio(text)


def _provider_with_response(text: str) -> GeminiVisionProvider:
    provider = GeminiVisionProvider(api_key="test-key", model="gemini-2.5-flash")
    provider._client = FakeClient(text)  # type: ignore[assignment]
    return provider


async def test_gemini_parses_valid_json() -> None:
    provider = _provider_with_response(SAMPLE_ANALYSIS.model_dump_json())
    analysis = await provider.analyze_style(b"fake-image-bytes", "image/png")
    assert isinstance(analysis, StyleAnalysis)
    assert analysis.style_name == "Cyberpunk Poster"
    assert analysis.style_dna.color_palette == ["#0f172a", "#e879f9", "#22d3ee"]
    assert analysis.style_dna.camera == "eye level, 35mm, shallow depth of field"
    assert analysis.generated_prompt


async def test_gemini_empty_response_raises() -> None:
    provider = _provider_with_response("")
    with pytest.raises(VisionError):
        await provider.analyze_style(b"data", "image/png")


async def test_gemini_malformed_json_raises() -> None:
    provider = _provider_with_response("not json")
    with pytest.raises(VisionError):
        await provider.analyze_style(b"data", "image/png")


async def test_gemini_validation_failure_raises() -> None:
    provider = _provider_with_response(json.dumps({"style_name": "x"}))
    with pytest.raises(VisionError):
        await provider.analyze_style(b"data", "image/png")


def test_factory_prefers_gemini_when_configured() -> None:
    settings = Settings(gemini_api_key="gemini-key", openai_api_key="openai-key")
    provider = create_vision_provider(settings)
    assert isinstance(provider, GeminiVisionProvider)
    assert provider.name == "gemini"


def test_factory_falls_back_to_openai() -> None:
    settings = Settings(gemini_api_key="", openai_api_key="openai-key")
    provider = create_vision_provider(settings)
    assert isinstance(provider, OpenAIVisionProvider)


def test_factory_raises_without_keys() -> None:
    settings = Settings(gemini_api_key="", openai_api_key="")
    with pytest.raises(VisionError):
        create_vision_provider(settings)


# ------------------------- retry / rate-limit handling -------------------------


class FlakyError(Exception):
    def __init__(self, code: int, message: str) -> None:
        super().__init__(message)
        self.code = code


class FlakyModels:
    def __init__(self, failures: int, error: Exception, text: str) -> None:
        self._failures = failures
        self._error = error
        self._text = text
        self.calls = 0

    async def generate_content(self, **kwargs):  # noqa: ANN001, ANN003
        self.calls += 1
        if self.calls <= self._failures:
            raise self._error
        return FakeResponse(self._text)


class FlakyClient:
    def __init__(self, failures: int, error: Exception, text: str) -> None:
        self.aio = FlakyAio(failures, error, text)


class FlakyAio:
    def __init__(self, failures: int, error: Exception, text: str) -> None:
        self.models = FlakyModels(failures, error, text)


def _flaky_provider(
    failures: int, error: Exception, text: str = SAMPLE_ANALYSIS.model_dump_json()
) -> GeminiVisionProvider:
    provider = GeminiVisionProvider(api_key="test-key", model="gemini-2.5-flash")
    provider._client = FlakyClient(failures, error, text)  # type: ignore[assignment]
    return provider


async def _noop_sleep(_: float) -> None:
    return None


async def test_gemini_retries_429_then_succeeds(monkeypatch) -> None:
    """A 429 rate limit is retried (2s, 5s, 10s) and then succeeds."""
    monkeypatch.setattr("app.providers.base.asyncio.sleep", _noop_sleep)
    provider = _flaky_provider(
        failures=2,
        error=FlakyError(429, "429 RESOURCE_EXHAUSTED. Please try again later."),
    )
    analysis = await provider.analyze_style(b"data", "image/png")
    assert isinstance(analysis, StyleAnalysis)
    assert analysis.style_name == "Cyberpunk Poster"
    # 2 failed attempts + 1 successful attempt (no duplicate work beyond retries).
    assert provider._client.aio.models.calls == 3


async def test_gemini_gives_up_after_max_retries(monkeypatch) -> None:
    """Persistent 429 exhausts 3 retries and surfaces a friendly VisionError."""
    monkeypatch.setattr("app.providers.base.asyncio.sleep", _noop_sleep)
    provider = _flaky_provider(
        failures=99,
        error=FlakyError(429, "429 quota exceeded, retry later"),
    )
    with pytest.raises(VisionError) as excinfo:
        await provider.analyze_style(b"data", "image/png")
    # 1 attempt + 3 retries = 4 calls, then it stops.
    assert provider._client.aio.models.calls == 4
    assert excinfo.value.status_code == 429
    assert excinfo.value.code == "quota_exceeded"
    assert "limit" in excinfo.value.args[0].lower()


async def test_gemini_does_not_retry_non_transient(monkeypatch) -> None:
    """A 400 (invalid payload) is a single call, no backoff sleep."""
    monkeypatch.setattr("app.providers.base.asyncio.sleep", _noop_sleep)
    provider = _flaky_provider(
        failures=99,
        error=FlakyError(400, "400 INVALID_ARGUMENT: bad schema"),
    )
    with pytest.raises(VisionError) as excinfo:
        await provider.analyze_style(b"data", "image/png")
    assert provider._client.aio.models.calls == 1
    assert excinfo.value.status_code == 400
    assert excinfo.value.code == "provider_error"


async def test_gemini_invalid_api_key_is_not_retried(monkeypatch) -> None:
    """An invalid API key fails fast with the right error code."""
    monkeypatch.setattr("app.providers.base.asyncio.sleep", _noop_sleep)
    provider = _flaky_provider(
        failures=99,
        error=FlakyError(403, "403 PERMISSION_DENIED: API key not valid"),
    )
    with pytest.raises(VisionError) as excinfo:
        await provider.analyze_style(b"data", "image/png")
    assert provider._client.aio.models.calls == 1
    assert excinfo.value.code == "invalid_api_key"
