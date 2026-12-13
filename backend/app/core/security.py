"""Supabase JWT verification.

The frontend authenticates with Supabase (email / Google / anonymous) and sends
the resulting access token as `Authorization: Bearer <token>`. We verify the
signature using the project's JWT secret, then trust `sub` as the user id.
"""

from datetime import datetime, timezone

import jwt
from fastapi import Header, HTTPException


class AuthError(HTTPException):
    def __init__(self, detail: str, status_code: int = 401) -> None:
        super().__init__(status_code=status_code, detail=detail)


def _now() -> datetime:
    return datetime.now(timezone.utc)


# Cache one JWKS client per project URL (it caches fetched keys internally).
_jwks_clients: dict[str, jwt.PyJWKClient] = {}


def _jwks_client(supabase_url: str) -> jwt.PyJWKClient:
    if supabase_url not in _jwks_clients:
        _jwks_clients[supabase_url] = jwt.PyJWKClient(f"{supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json")
    return _jwks_clients[supabase_url]


def verify_supabase_token(authorization: str, jwt_secret: str, supabase_url: str = "") -> str:
    """Verify a Supabase access token and return the user id (`sub`).

    Supports both HS256 (legacy shared secret) and ES256 (asymmetric signing
    keys via the project's JWKS endpoint), since new Supabase projects sign
    tokens with ES256 by default.
    """
    if not authorization:
        raise AuthError("Missing Authorization header.")

    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise AuthError("Authorization header must use the Bearer scheme.")

    try:
        alg = jwt.get_unverified_header(token).get("alg", "")
    except jwt.InvalidTokenError:
        raise AuthError("Invalid session token.") from None

    try:
        if alg == "HS256":
            if not jwt_secret:
                raise HTTPException(
                    status_code=503,
                    detail="Backend is missing SUPABASE_JWT_SECRET configuration.",
                )
            payload = jwt.decode(token, jwt_secret, algorithms=["HS256"], options={"verify_aud": False})
        elif alg == "ES256":
            if not supabase_url:
                raise HTTPException(
                    status_code=503,
                    detail="Backend is missing SUPABASE_URL configuration for token verification.",
                )
            signing_key = _jwks_client(supabase_url).get_signing_key_from_jwt(token)
            payload = jwt.decode(
                token,
                getattr(signing_key, "key", signing_key),
                algorithms=["ES256"],
                options={"verify_aud": False},
            )
        else:
            raise AuthError("Invalid session token.")
    except jwt.ExpiredSignatureError:
        raise AuthError("Session has expired. Please sign in again.") from None
    except HTTPException:
        raise
    except jwt.InvalidTokenError:
        raise AuthError("Invalid session token.") from None

    user_id = payload.get("sub")
    if not user_id:
        raise AuthError("Token is missing the subject claim.")
    return user_id
