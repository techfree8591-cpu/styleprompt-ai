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


def test_no_scheme_prefix_raises() -> None:
    with pytest.raises(HTTPException) as exc:
        verify_supabase_token(make_token(), TEST_JWT_SECRET)
    assert exc.value.status_code == 401


def test_empty_bearer_token_raises() -> None:
    with pytest.raises(HTTPException) as exc:
        verify_supabase_token("Bearer ", TEST_JWT_SECRET)
    assert exc.value.status_code == 401


def test_token_without_subject_raises() -> None:
    import jwt as pyjwt

    token = pyjwt.encode({"role": "authenticated"}, TEST_JWT_SECRET, algorithm="HS256")
    with pytest.raises(HTTPException) as exc:
        verify_supabase_token(f"Bearer {token}", TEST_JWT_SECRET)
    assert exc.value.status_code == 401


def test_guest_fallback_dev_mode_accepts_any_bearer(client, settings) -> None:
    """No JWT secret configured -> dev guest fallback: any Bearer works, none/malformed rejected."""
    from app.api import deps
    from app.core.config import Settings
    from app.main import app

    app.dependency_overrides[deps.get_settings] = lambda: Settings(
        openai_api_key="sk-test",
        supabase_url="",
        supabase_service_role_key="",
        supabase_jwt_secret="",
        daily_free_limit=15,
    )
    assert client.get("/api/limits", headers={"Authorization": "Bearer guest-token"}).status_code == 200
    assert client.get("/api/limits").status_code == 401
    assert client.get("/api/limits", headers={"Authorization": "guest-token"}).status_code == 401


def test_health_reports_auth_readiness_without_secrets(client) -> None:
    body = client.get("/api/health").json()
    assert body["auth_configured"] is True  # fixture settings set a JWT secret
    assert body["status"] == "ok"


def test_es256_token_verified_via_jwks(monkeypatch) -> None:
    """New Supabase projects sign with ES256; verify via JWKS public key."""
    import jwt as pyjwt
    from cryptography.hazmat.primitives.asymmetric import ec

    from app.core import security

    private_key = ec.generate_private_key(ec.SECP256R1())
    public_key = private_key.public_key()

    class _FakeJwksClient:
        def get_signing_key_from_jwt(self, token):
            return public_key

    monkeypatch.setattr(security, "_jwks_client", lambda url: _FakeJwksClient())
    token = pyjwt.encode(
        {"sub": "user-es256", "exp": 4102444800},
        private_key,
        algorithm="ES256",
        headers={"kid": "test-key"},
    )
    assert (
        security.verify_supabase_token(f"Bearer {token}", "", "https://proj.supabase.co")
        == "user-es256"
    )


def test_missing_jwt_secret_raises_503() -> None:
    with pytest.raises(HTTPException) as exc:
        verify_supabase_token(f"Bearer {make_token()}", "")
    assert exc.value.status_code == 503
