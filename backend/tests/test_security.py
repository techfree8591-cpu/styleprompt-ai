"""Tests for Supabase JWT verification."""

import pytest
from fastapi import HTTPException

from app.core.security import verify_supabase_token
from tests.conftest import TEST_JWT_SECRET, make_token


def test_valid_token_returns_user_id() -> None:
    assert verify_supabase_token(f"Bearer {make_token()}", TEST_JWT_SECRET) == "user-123"


def test_missing_header_raises() -> None:
    with pytest.raises(HTTPException) as exc:
        verify_supabase_token("", TEST_JWT_SECRET)
    assert exc.value.status_code == 401


def test_wrong_scheme_raises() -> None:
    with pytest.raises(HTTPException) as exc:
        verify_supabase_token(f"Basic {make_token()}", TEST_JWT_SECRET)
    assert exc.value.status_code == 401


def test_invalid_token_raises() -> None:
    with pytest.raises(HTTPException) as exc:
        verify_supabase_token("Bearer not.a.token", TEST_JWT_SECRET)
    assert exc.value.status_code == 401


def test_wrong_secret_raises() -> None:
    token = make_token()
    with pytest.raises(HTTPException) as exc:
        verify_supabase_token(f"Bearer {token}", "a-different-secret")
    assert exc.value.status_code == 401


def test_expired_token_raises() -> None:
    token = make_token(ttl_seconds=-10)
    with pytest.raises(HTTPException) as exc:
        verify_supabase_token(f"Bearer {token}", TEST_JWT_SECRET)
    assert exc.value.status_code == 401


def test_missing_jwt_secret_raises_503() -> None:
    with pytest.raises(HTTPException) as exc:
        verify_supabase_token(f"Bearer {make_token()}", "")
    assert exc.value.status_code == 503
