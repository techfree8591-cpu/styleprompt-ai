"""Direct image generation behind a provider abstraction.

Quota: ponytail — per-process in-memory daily counter (no DB migration).
Upgrade path: move counts into a `generations` table / store method when
multi-instance deploys make per-process counts too loose.
"""

import base64
import logging
from abc import ABC, abstractmethod
from datetime import UTC, datetime

from google import genai
from google.genai import types

from app.core.config import Settings
from app.providers.base import VisionError, call_with_retry

logger = logging.getLogger(__name__)

_counts: dict[tuple[str, str], int] = {}


def _key(user_id: str) -> tuple[str, str]:
    return (user_id, datetime.now(UTC).date().isoformat())


def generations_used(user_id: str) -> int:
    return _counts.get(_key(user_id), 0)


def generations_remaining(user_id: str, settings: Settings) -> int:
    if settings.dev_unlimited:
        return 999
    return max(0, settings.free_daily_generations - generations_used(user_id))


def consume_generation(user_id: str) -> None:
    _counts[_key(user_id)] = generations_used(user_id) + 1


class ImageGenProvider(ABC):
    name: str = "base"

    @abstractmethod
    async def generate(
        self,
        *,
        prompt: str,
        subject_text: str,
        subject_image: bytes | None,
        subject_mime: str | None,
        aspect_ratio: str,
    ) -> tuple[str, str]:
        """Return (base64_data, mime_type)."""
        ...


class GeminiImageGenProvider(ImageGenProvider):
    name = "gemini-image"

    def __init__(self, api_key: str, model: str = "gemini-2.5-flash-image") -> None:
        if not api_key:
            raise VisionError("GEMINI_API_KEY is not configured on the backend.")
        self._client = genai.Client(api_key=api_key)
        self.model = model

    async def generate(
        self,
        *,
        prompt: str,
        subject_text: str,
        subject_image: bytes | None,
        subject_mime: str | None,
        aspect_ratio: str,
    ) -> tuple[str, str]:
        parts = []
        if subject_image:
            parts.append(types.Part.from_bytes(data=subject_image, mime_type=subject_mime or "image/png"))
        instruction = (
            f"Generate an image now. Subject: {subject_text or 'a subject'}. "
            f"Apply this exact visual style: {prompt} "
            f"Use aspect ratio {aspect_ratio}."
        )
        parts.append(instruction)
        response = await call_with_retry(
            lambda: self._client.aio.models.generate_content(
                model=self.model,
                contents=parts,
            ),
            provider_name=self.name,
            logger=logger,
        )
        # Walk candidates for the first inline image part (shape varies by SDK version).
        try:
            candidates = response.candidates or []
            for cand in candidates:
                for part in (cand.content.parts if cand.content else []) or []:
                    data = getattr(getattr(part, "inline_data", None), "data", None)
                    if data:
                        mime = getattr(part.inline_data, "mime_type", None) or "image/png"
                        # SDK gives raw image bytes; some versions give a b64 str.
                        b64 = base64.b64encode(bytes(data)).decode() if isinstance(data, (bytes, bytearray)) else str(data)
                        return b64, mime
        except Exception as exc:
            raise VisionError("The image service returned an unusable response.") from exc
        raise VisionError("The image service did not return an image. Your model or key tier may not support image generation.")
