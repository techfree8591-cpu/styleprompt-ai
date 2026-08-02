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


def verify_supabase_token(authorization: str, jwt_secret: str) -> str:
    """Verify a Supabase access token and return the user id (`sub`)."""
    if not authorization:
        raise AuthError("Missing Authorization header.")

    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise AuthError("Authorization header must use the Bearer scheme.")

    if not jwt_secret:
        raise HTTPException(
            status_code=503,
            detail="Backend is missing SUPABASE_JWT_SECRET configuration.",
        )

    try:
        payload = jwt.decode(token, jwt_secret, algorithms=["HS256"], options={"verify_aud": False})
    except jwt.ExpiredSignatureError:
        raise AuthError("Session has expired. Please sign in again.")
    except jwt.InvalidTokenError:
        raise AuthError("Invalid session token.")

    user_id = payload.get("sub")
    if not user_id:
        raise AuthError("Token is missing the subject claim.")
    return user_id
