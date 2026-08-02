"""POST /api/analyze — upload an image, get a style analysis."""

import logging
import mimetypes
import os
import time

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile

from app.api.deps import get_current_user, get_provider, get_store
from app.core.config import Settings, get_settings
from app.models.schemas import AnalyzeResponse
from app.providers.base import (
    ERROR_CODE_USER_RATE_LIMIT,
    VisionError,
    VisionProvider,
    friendly_provider_message,
)
from app.services.analysis import AnalysisService, RateLimitError
from app.services.store import SupabaseStore

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["analyze"])

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_MIMES = {"image/jpeg", "image/png", "image/webp"}


def _error_headers(code: str) -> dict[str, str]:
    """Machine-readable error code so the UI can classify failures."""
    return {"X-Error-Code": code}


@router.post("/analyze", response_model=AnalyzeResponse, status_code=201)
async def analyze_image(
    file: UploadFile = File(...),
    user_id: str = Depends(get_current_user),
    provider: VisionProvider = Depends(get_provider),
    store: SupabaseStore = Depends(get_store),
    settings: Settings = Depends(get_settings),
) -> AnalyzeResponse:
    """Validate the upload, run style analysis, persist, and return the recipe."""
    data, mime_type, extension = await _read_validated_image(file, settings)
    logger.info(
        "upload.accepted",
        extra={
            "event": "upload",
            "user_id": user_id,
            "extension": extension,
            "mime_type": mime_type,
            "size_bytes": len(data),
        },
    )

    service = AnalysisService(provider=provider, store=store, settings=settings)
    started = time.perf_counter()
    try:
        service.enforce_daily_limit(user_id)
        result = await service.analyze(
            user_id=user_id,
            image_bytes=data,
            mime_type=mime_type,
            extension=extension,
        )
        logger.info(
            "analysis.completed",
            extra={
                "event": "analysis",
                "user_id": user_id,
                "analysis_id": result.id,
                "provider": result.ai_provider,
                "duration_ms": round((time.perf_counter() - started) * 1000, 1),
            },
        )
        return result
    except RateLimitError as exc:
        logger.warning(
            "analysis.rate_limited",
            extra={
                "event": "analysis_error",
                "user_id": user_id,
                "error_code": ERROR_CODE_USER_RATE_LIMIT,
                "status_code": 429,
                "reason": str(exc),
            },
        )
        raise HTTPException(
            status_code=429,
            detail=str(exc),
            headers=_error_headers(ERROR_CODE_USER_RATE_LIMIT),
        ) from exc
    except VisionError as exc:
        logger.warning(
            "analysis.failed",
            extra={
                "event": "analysis_error",
                "user_id": user_id,
                "error_code": exc.code,
                "status_code": exc.status_code,
                "reason": str(exc),
                "duration_ms": round((time.perf_counter() - started) * 1000, 1),
            },
        )
        raise HTTPException(
            status_code=exc.status_code,
            # Always surface a user-safe message, never raw provider output.
            detail=friendly_provider_message(str(exc), exc.status_code, exc.code),
            headers=_error_headers(exc.code),
        ) from exc


async def _read_validated_image(file: UploadFile, settings: Settings) -> tuple[bytes, str, str]:
    """Read and validate an upload. Returns (bytes, mime_type, extension)."""
    filename = (file.filename or "").lower()
    extension = _extension_for(filename)

    if extension not in ALLOWED_EXTENSIONS:
        logger.warning(
            "upload.rejected",
            extra={
                "event": "upload_error",
                "reason": "unsupported_extension",
                "extension": extension,
            },
        )
        raise HTTPException(status_code=415, detail="Unsupported file type. Use JPG, PNG, or WEBP.")

    data = await file.read()
    if not data:
        logger.warning("upload.rejected", extra={"event": "upload_error", "reason": "empty_file"})
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(data) > settings.max_upload_bytes:
        logger.warning(
            "upload.rejected",
            extra={"event": "upload_error", "reason": "too_large", "size_bytes": len(data)},
        )
        max_mb = settings.max_upload_bytes // (1024 * 1024)
        raise HTTPException(
            status_code=413,
            detail=f"File too large. Max size is {max_mb} MB.",
        )

    # Best-effort magic-byte check (independent of the client-supplied extension).
    mime_type = mimetypes.guess_type(filename)[0] or "application/octet-stream"
    if mime_type not in ALLOWED_MIMES or not _looks_like_image(data, mime_type):
        logger.warning(
            "upload.rejected",
            extra={"event": "upload_error", "reason": "content_mismatch", "mime_type": mime_type},
        )
        raise HTTPException(
            status_code=415,
            detail="File content does not match an allowed image type (JPG, PNG, WEBP).",
        )

    return data, mime_type, extension


def _extension_for(filename: str) -> str:
    return os.path.splitext(filename)[1]


def _looks_like_image(data: bytes, mime_type: str) -> bool:
    """Cheap magic-number sniff on the first bytes."""
    if mime_type == "image/jpeg":
        return data.startswith(b"\xff\xd8\xff")
    if mime_type == "image/png":
        return data.startswith(b"\x89PNG\r\n\x1a\n")
    if mime_type == "image/webp":
        return data.startswith(b"RIFF") and data[8:12] == b"WEBP"
    return False
