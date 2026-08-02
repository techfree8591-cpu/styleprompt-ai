"""Tests for the shared provider retry/backoff and error classification."""

import logging
from unittest.mock import patch

import pytest

from app.providers.base import (
    ERROR_CODE_INVALID_API_KEY,
    ERROR_CODE_NETWORK_TIMEOUT,
    ERROR_CODE_QUOTA_EXCEEDED,
    ERROR_CODE_RATE_LIMIT,
    ERROR_CODE_SERVER_ERROR,
    VisionError,
    call_with_retry,
    classify_provider_error,
    friendly_provider_message,
    provider_status_code,
)

logger = logging.getLogger(__name__)


class RateLimitLike(Exception):
    status_code = 429


class BadRequestLike(Exception):
    status_code = 400


class ServerErrorLike(Exception):
    status_code = 503


class TimeoutLike(Exception):
    status_code = 408


class NetworkLike(Exception):
    """Transport failure — no HTTP status."""


# ------------------------- classification -------------------------


def test_classify_429_is_rate_limit() -> None:
    assert classify_provider_error("rate limit", 429) == ERROR_CODE_RATE_LIMIT


def test_classify_429_with_quota_message_is_quota() -> None:
    assert (
        classify_provider_error("Quota exceeded for tokens per minute", 429)
        == ERROR_CODE_QUOTA_EXCEEDED
    )


def test_classify_403_resource_exhausted_is_quota() -> None:
    assert (
        classify_provider_error("RESOURCE_EXHAUSTED: quota", 403)
        == ERROR_CODE_QUOTA_EXCEEDED
    )


def test_classify_401_is_invalid_key() -> None:
    assert classify_provider_error("Invalid API key", 401) == ERROR_CODE_INVALID_API_KEY


def test_classify_5xx_is_server_error() -> None:
    assert classify_provider_error("boom", 503) == ERROR_CODE_SERVER_ERROR


def test_classify_408_is_network_timeout() -> None:
    assert classify_provider_error("timed out", 408) == ERROR_CODE_NETWORK_TIMEOUT


def test_classify_transport_timeout_is_network_timeout() -> None:
    assert (
        classify_provider_error("ConnectTimeout: connection timed out", None)
        == ERROR_CODE_NETWORK_TIMEOUT
    )


def test_classify_400_is_generic() -> None:
    assert classify_provider_error("invalid_argument", 400) == "provider_error"


# ------------------------- status extraction -------------------------


def test_provider_status_code_from_attribute() -> None:
    assert provider_status_code(RateLimitLike("x")) == 429


def test_provider_status_code_from_message() -> None:
    assert provider_status_code(NetworkLike("HTTP 429 Too Many Requests")) == 429


def test_provider_status_code_unknown_is_none() -> None:
    assert provider_status_code(NetworkLike("connection reset by peer")) is None


# ------------------------- retry behavior -------------------------


async def _noop_sleep(_: float) -> None:
    return None


def _patch_sleep() -> patch:
    """Patch asyncio.sleep with a MagicMock whose side effect is a no-op,
    so the test can both avoid real delays and assert on sleep calls."""
    return patch("app.providers.base.asyncio.sleep")


async def test_retries_with_2_5_10_backoff_then_succeeds() -> None:
    delays: list[float] = []
    calls = {"n": 0}

    async def fake_sleep(seconds: float) -> None:
        delays.append(seconds)

    async def flaky():
        calls["n"] += 1
        if calls["n"] <= 3:  # fail 3x (2s, 5s, 10s), succeed on 4th attempt
            raise RateLimitLike("rate limited")
        return "ok"

    with patch("app.providers.base.asyncio.sleep", fake_sleep):
        result = await call_with_retry(
            flaky, provider_name="test", logger=logger, max_retries=3
        )
    assert result == "ok"
    assert calls["n"] == 4
    assert delays == [2.0, 5.0, 10.0]


async def test_gives_up_after_max_retries_with_friendly_error() -> None:
    calls = {"n": 0}

    async def always_fail():
        calls["n"] += 1
        raise RateLimitLike("rate limited")

    with patch("app.providers.base.asyncio.sleep", _noop_sleep):
        with pytest.raises(VisionError) as excinfo:
            await call_with_retry(
                always_fail, provider_name="test", logger=logger, max_retries=3
            )
    assert calls["n"] == 4  # 1 attempt + 3 retries
    err = excinfo.value
    assert err.status_code == 429
    assert err.code == ERROR_CODE_RATE_LIMIT
    assert "busy" in err.args[0].lower()


async def test_non_retryable_failure_does_not_retry() -> None:
    calls = {"n": 0}

    async def bad_request():
        calls["n"] += 1
        raise BadRequestLike("invalid argument")

    with _patch_sleep() as sleep_mock:
        sleep_mock.side_effect = _noop_sleep
        with pytest.raises(VisionError) as excinfo:
            await call_with_retry(bad_request, provider_name="test", logger=logger)
    assert calls["n"] == 1
    sleep_mock.assert_not_called()
    assert excinfo.value.status_code == 400
    assert excinfo.value.code == "provider_error"


async def test_invalid_key_does_not_retry() -> None:
    class AuthLike(Exception):
        status_code = 401

    calls = {"n": 0}

    async def bad_key():
        calls["n"] += 1
        raise AuthLike("Invalid API key provided")

    with _patch_sleep() as sleep_mock:
        sleep_mock.side_effect = _noop_sleep
        with pytest.raises(VisionError) as excinfo:
            await call_with_retry(bad_key, provider_name="test", logger=logger)
    assert calls["n"] == 1
    sleep_mock.assert_not_called()
    assert excinfo.value.code == ERROR_CODE_INVALID_API_KEY
    assert "authentication" in excinfo.value.args[0].lower()


async def test_transport_failure_maps_to_502() -> None:
    calls = {"n": 0}

    async def offline():
        calls["n"] += 1
        raise NetworkLike("connection reset by peer")

    with _patch_sleep() as sleep_mock:
        sleep_mock.side_effect = _noop_sleep
        with pytest.raises(VisionError) as excinfo:
            await call_with_retry(offline, provider_name="test", logger=logger)
    # Transient network failures are retried too.
    assert calls["n"] == 4
    sleep_mock.assert_called()
    assert excinfo.value.status_code == 502
    assert excinfo.value.code == ERROR_CODE_NETWORK_TIMEOUT


async def test_successful_first_attempt_never_sleeps() -> None:
    async def ok():
        return "ok"

    with _patch_sleep() as sleep_mock:
        sleep_mock.side_effect = _noop_sleep
        result = await call_with_retry(ok, provider_name="test", logger=logger)
    assert result == "ok"
    sleep_mock.assert_not_called()


def test_friendly_messages_are_user_safe() -> None:
    assert "busy" in friendly_provider_message("dump", 429).lower()
    assert "limit" in friendly_provider_message("quota exceeded", 429).lower()
    # Verbose provider dumps collapse to a short first sentence.
    msg = friendly_provider_message("line1\nline2\nline3", 400)
    assert "line2" not in msg
