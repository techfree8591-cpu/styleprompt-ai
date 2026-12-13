"""Shared FastAPI dependencies."""

import logging

from fastapi import Depends, Header, HTTPException

from app.core.config import Settings, get_settings
from app.core.security import verify_supabase_token
from app.providers.base import VisionError, VisionProvider
from app.providers.factory import create_vision_provider
from app.services.image_gen import GeminiImageGenProvider, ImageGenProvider
from app.services.store import Store, create_store

logger = logging.getLogger(__name__)

DEV_USER_ID = "dev-user"


def get_current_user(
    authorization: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
) -> str:
    """Return the verified user id.

    With Supabase configured this verifies the JWT. Without a JWT secret
    (local dev mode) any Bearer token is accepted and mapped to a stable
    local user id.
    """
    if not settings.supabase_jwt_secret and not settings.supabase_url:
        user_id = _dev_user_id(authorization)
        logger.info(
            "auth.ok",
            extra={"event": "auth", "user_id": user_id, "method": "dev-token"},
        )
        return user_id
    try:
        user_id = verify_supabase_token(
            authorization or "", settings.supabase_jwt_secret, settings.supabase_url
        )
    except HTTPException as exc:
        logger.warning(
            "auth.failed",
            extra={
                "event": "auth_failed",
                "status_code": exc.status_code,
                "reason": str(exc.detail),
            },
        )
        raise
    logger.info("auth.ok", extra={"event": "auth", "user_id": user_id, "method": "jwt"})
    return user_id


def _dev_user_id(authorization: str | None) -> str:
    """Local dev auth: require the Bearer scheme, then use a stable user id."""
    if not authorization:
        raise HTTPException(status_code=401, detail="Missing Authorization header.")
    scheme, _, _ = authorization.partition(" ")
    if scheme.lower() != "bearer":
        raise HTTPException(
            status_code=401,
            detail="Authorization header must use the Bearer scheme.",
        )
    return DEV_USER_ID


def get_provider(settings: Settings = Depends(get_settings)) -> VisionProvider:
    try:
        return create_vision_provider(settings)
    except VisionError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


def get_image_provider(settings: Settings = Depends(get_settings)) -> ImageGenProvider:
    try:
        return GeminiImageGenProvider(settings.gemini_api_key, settings.gemini_image_model)
    except VisionError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


def get_store(settings: Settings = Depends(get_settings)) -> Store:
    try:
        return create_store(settings)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
