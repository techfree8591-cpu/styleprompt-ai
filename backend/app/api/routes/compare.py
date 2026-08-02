"""Compare Styles endpoints.

- POST /api/compare            — upload two images, get a full style comparison
- POST /api/compare/saved      — upload one image, compare against a saved style
- GET  /api/comparisons        — comparison history
- GET  /api/comparisons/{id}   — one saved comparison
- DELETE /api/comparisons/{id} — delete a saved comparison
"""

import logging
import time

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile

from app.api.deps import get_current_user, get_provider, get_store
from app.api.routes.analyze import _error_headers, _read_validated_image
from app.core.config import Settings, get_settings
from app.models.schemas import CompareResponse, ComparisonHistoryItem
from app.providers.base import (
    ERROR_CODE_USER_RATE_LIMIT,
    VisionError,
    VisionProvider,
    friendly_provider_message,
)
from app.services.analysis import (
    AnalysisService,
    RateLimitError,
    SavedStyleNotFoundError,
)
from app.services.store import Store

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["compare"])


def _signed(path: str, store: Store) -> str | None:
    """Signed URL for a storage path, or None when the path is empty."""
    return store.signed_url(path) if path else None


def _row_to_history_item(row: dict, store: Store) -> ComparisonHistoryItem:
    style_a = row.get("style_a", {}) or {}
    style_b = row.get("style_b", {}) or {}
    return ComparisonHistoryItem(
        id=row["id"],
        style_name_a=style_a.get("style_name", "Style A"),
        style_name_b=style_b.get("style_name", "Style B"),
        image_url_a=_signed(row.get("image_path_a", ""), store),
        image_url_b=_signed(row.get("image_path_b", ""), store),
        similarity_score=row.get("similarity_score", 0),
        ai_provider=row.get("ai_provider", ""),
        created_at=row["created_at"],
    )


@router.post("/compare", response_model=CompareResponse, status_code=201)
async def compare_images(
    file_a: UploadFile,
    file_b: UploadFile,
    user_id: str = Depends(get_current_user),
    provider: VisionProvider = Depends(get_provider),
    store: Store = Depends(get_store),
    settings: Settings = Depends(get_settings),
) -> CompareResponse:
    """Validate both uploads, analyze each style, then compare them."""
    data_a, mime_a, ext_a = await _read_validated_image(file_a, settings)
    data_b, mime_b, ext_b = await _read_validated_image(file_b, settings)

    service = AnalysisService(provider=provider, store=store, settings=settings)
    started = time.perf_counter()
    try:
        # A comparison runs the analyze pipeline twice, so reserve two slots.
        service.enforce_daily_limit(user_id, cost=2)
        result = await service.compare(
            user_id=user_id,
            image_a=data_a,
            mime_a=mime_a,
            ext_a=ext_a,
            image_b=data_b,
            mime_b=mime_b,
            ext_b=ext_b,
        )
        logger.info(
            "comparison.completed",
            extra={
                "event": "comparison",
                "user_id": user_id,
                "comparison_id": result.id,
                "provider": result.ai_provider,
                "duration_ms": round((time.perf_counter() - started) * 1000, 1),
            },
        )
        return result
    except RateLimitError as exc:
        logger.warning(
            "comparison.rate_limited",
            extra={
                "event": "comparison_error",
                "user_id": user_id,
                "error_code": ERROR_CODE_USER_RATE_LIMIT,
                "status_code": 429,
            },
        )
        raise HTTPException(
            status_code=429,
            detail=str(exc),
            headers=_error_headers(ERROR_CODE_USER_RATE_LIMIT),
        ) from exc
    except VisionError as exc:
        logger.warning(
            "comparison.failed",
            extra={
                "event": "comparison_error",
                "user_id": user_id,
                "error_code": exc.code,
                "status_code": exc.status_code,
                "duration_ms": round((time.perf_counter() - started) * 1000, 1),
            },
        )
        raise HTTPException(
            status_code=exc.status_code,
            # Always surface a user-safe message, never raw provider output.
            detail=friendly_provider_message(str(exc), exc.status_code, exc.code),
            headers=_error_headers(exc.code),
        ) from exc


@router.post("/compare/saved", response_model=CompareResponse, status_code=201)
async def compare_with_saved(
    file: UploadFile = File(...),
    saved_analysis_id: str = Form(...),
    user_id: str = Depends(get_current_user),
    provider: VisionProvider = Depends(get_provider),
    store: Store = Depends(get_store),
    settings: Settings = Depends(get_settings),
) -> CompareResponse:
    """Analyze the uploaded image, then compare it against a saved style.

    The saved style's stored analysis is reused as-is (no re-analysis); only
    the new upload consumes a quota slot, so we enforce with cost=1.
    """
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
        service.enforce_daily_limit(user_id, cost=1)
        result = await service.compare_with_saved(
            user_id=user_id,
            image_bytes=data,
            mime_type=mime_type,
            extension=extension,
            saved_analysis_id=saved_analysis_id,
        )
        logger.info(
            "comparison.completed",
            extra={
                "event": "comparison",
                "user_id": user_id,
                "comparison_id": result.id,
                "provider": result.ai_provider,
                "duration_ms": round((time.perf_counter() - started) * 1000, 1),
            },
        )
        return result
    except SavedStyleNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except RateLimitError as exc:
        logger.warning(
            "comparison.rate_limited",
            extra={
                "event": "comparison_error",
                "user_id": user_id,
                "error_code": ERROR_CODE_USER_RATE_LIMIT,
                "status_code": 429,
            },
        )
        raise HTTPException(
            status_code=429,
            detail=str(exc),
            headers=_error_headers(ERROR_CODE_USER_RATE_LIMIT),
        ) from exc
    except VisionError as exc:
        logger.warning(
            "comparison.failed",
            extra={
                "event": "comparison_error",
                "user_id": user_id,
                "error_code": exc.code,
                "status_code": exc.status_code,
                "duration_ms": round((time.perf_counter() - started) * 1000, 1),
            },
        )
        raise HTTPException(
            status_code=exc.status_code,
            # Always surface a user-safe message, never raw provider output.
            detail=friendly_provider_message(str(exc), exc.status_code, exc.code),
            headers=_error_headers(exc.code),
        ) from exc


@router.get("/comparisons", response_model=list[ComparisonHistoryItem])
def list_comparisons(
    user_id: str = Depends(get_current_user),
    store: Store = Depends(get_store),
) -> list[ComparisonHistoryItem]:
    rows = store.list_comparisons(user_id)
    return [_row_to_history_item(row, store) for row in rows]


@router.get("/comparisons/{comparison_id}", response_model=CompareResponse)
def get_comparison(
    comparison_id: str,
    user_id: str = Depends(get_current_user),
    store: Store = Depends(get_store),
) -> CompareResponse:
    row = store.get_comparison(user_id, comparison_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Comparison not found.")
    return CompareResponse(
        style_a=row.get("style_a", {}),
        style_b=row.get("style_b", {}),
        similarity_score=row.get("similarity_score", 0),
        dimensions=row.get("dimensions", []),
        ai_summary=row.get("ai_summary", ""),
        merged_prompt=row.get("merged_prompt", ""),
        negative_prompt=row.get("negative_prompt", ""),
        id=row["id"],
        image_url_a=_signed(row.get("image_path_a", ""), store),
        image_url_b=_signed(row.get("image_path_b", ""), store),
        ai_provider=row.get("ai_provider", ""),
        created_at=row.get("created_at"),
    )


@router.delete("/comparisons/{comparison_id}", response_model=dict)
def delete_comparison(
    comparison_id: str,
    user_id: str = Depends(get_current_user),
    store: Store = Depends(get_store),
) -> dict:
    if not store.delete_comparison(user_id, comparison_id):
        raise HTTPException(status_code=404, detail="Comparison not found.")
    return {"ok": True, "deleted": comparison_id}
