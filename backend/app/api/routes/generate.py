"""POST /api/generate — render an image with a locked style (quota-protected)."""

import logging
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile

from app.api.deps import get_current_user, get_image_provider, get_settings
from app.core.config import Settings
from app.models.schemas import GenerateImageResponse
from app.providers.base import (
    ERROR_CODE_USER_RATE_LIMIT,
    VisionError,
    friendly_provider_message,
)
from app.services.image_gen import (
    ImageGenProvider,
    consume_generation,
    generations_remaining,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["generate"])

MAX_SUBJECT_BYTES = 5 * 1024 * 1024
ALLOWED_MIMES = {"image/jpeg": b"\xff\xd8\xff", "image/png": b"\x89PNG\r\n\x1a\n"}


def _sniff(data: bytes) -> str | None:
    for mime, magic in ALLOWED_MIMES.items():
        if data.startswith(magic):
            return mime
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "image/webp"
    return None


@router.post("/generate", response_model=GenerateImageResponse)
async def generate_image(
    prompt: str = Form(...),
    negative_prompt: str = Form(""),
    aspect_ratio: Literal["1:1", "16:9", "9:16", "4:5"] = Form("1:1"),
    subject_text: str = Form(""),
    subject_image: UploadFile | None = File(default=None),
    user_id: str = Depends(get_current_user),
    provider: ImageGenProvider = Depends(get_image_provider),
    settings: Settings = Depends(get_settings),
) -> GenerateImageResponse:
    if generations_remaining(user_id, settings) <= 0:
        raise HTTPException(
            status_code=429,
            detail=f"Daily free generation limit reached ({settings.free_daily_generations}/day). Upgrade to Pro for unlimited.",
            headers={"X-Error-Code": ERROR_CODE_USER_RATE_LIMIT},
        )

    image_bytes: bytes | None = None
    mime: str | None = None
    if subject_image is not None and subject_image.filename:
        image_bytes = await subject_image.read()
        if len(image_bytes) > MAX_SUBJECT_BYTES:
            raise HTTPException(status_code=413, detail="Subject image is too large (max 5 MB).")
        mime = _sniff(image_bytes)
        if mime is None:
            raise HTTPException(status_code=415, detail="Unsupported subject image. Use JPG, PNG, or WEBP.")

    applied = prompt.strip()
    if negative_prompt.strip():
        applied += f" Avoid: {negative_prompt.strip()}"
    try:
        b64, out_mime = await provider.generate(
            prompt=applied,
            subject_text=subject_text.strip(),
            subject_image=image_bytes,
            subject_mime=mime,
            aspect_ratio=aspect_ratio,
        )
    except VisionError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail=friendly_provider_message(str(exc), exc.status_code, exc.code),
            headers={"X-Error-Code": exc.code},
        ) from exc

    consume_generation(user_id)
    return GenerateImageResponse(
        image_base64=b64,
        mime_type=out_mime,
        aspect_ratio=aspect_ratio,
        applied_prompt=applied,
        generations_remaining=generations_remaining(user_id, settings),
    )
