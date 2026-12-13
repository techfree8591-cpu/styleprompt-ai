"""Health check."""

from fastapi import APIRouter, Depends

from app.core.config import Settings, get_settings
from app.models.schemas import HealthResponse
from app.providers.base import VisionError
from app.providers.factory import create_vision_provider

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health(settings: Settings = Depends(get_settings)) -> HealthResponse:
    provider_name = ""
    try:
        provider_name = create_vision_provider(settings).name
    except VisionError:
        provider_name = ""
    return HealthResponse(
        ai_configured=settings.is_ai_configured,
        supabase_configured=settings.is_supabase_configured,
        auth_configured=bool(settings.supabase_jwt_secret),
        active_provider=provider_name,
    )
