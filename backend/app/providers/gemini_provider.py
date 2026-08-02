"""Google Gemini vision provider — the primary AI provider for the MVP.

Uses the `google-genai` SDK with an inline image part and a structured-output
JSON schema (`response_mime_type="application/json"` + `response_schema`) so
the backend receives exactly the contract the frontend expects.

Kept behind the VisionProvider interface so it can be swapped for OpenAI,
Claude, or any future provider without touching the app or API contract.
Transient failures (429 / 5xx / network) are retried by the shared
`call_with_retry` helper in `app.providers.base` (2s → 5s → 10s, max 3 retries).
"""

import json
import logging

from google import genai
from google.genai import types

from app.models.schemas import ComparisonResult, StyleAnalysis
from app.prompts.style_analysis import SYSTEM_PROMPT
from app.prompts.style_comparison import COMPARISON_SYSTEM_PROMPT
from app.providers.base import VisionError, VisionProvider, call_with_retry, parse_json_object

logger = logging.getLogger(__name__)


class GeminiVisionProvider(VisionProvider):
    name = "gemini"

    def __init__(self, api_key: str, model: str = "gemini-2.5-flash", max_retries: int = 3) -> None:
        if not api_key:
            raise VisionError("GEMINI_API_KEY is not configured on the backend.")
        self._client = genai.Client(api_key=api_key)
        self.model = model
        self.max_retries = max_retries

    async def analyze_style(self, image_bytes: bytes, mime_type: str) -> StyleAnalysis:
        response = await call_with_retry(
            lambda: self._client.aio.models.generate_content(
                model=self.model,
                contents=[
                    types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
                    (
                        "Analyze the visual style of this reference image. "
                        "Return the JSON exactly per the schema."
                    ),
                ],
                config=types.GenerateContentConfig(
                    system_instruction=SYSTEM_PROMPT,
                    response_mime_type="application/json",
                    # Pass the Pydantic model (not a plain dict): the SDK converts
                    # it to a clean Schema, while dicts gain `additionalProperties`
                    # keys that the Gemini API rejects (400 INVALID_ARGUMENT).
                    response_schema=StyleAnalysis,
                    max_output_tokens=8192,
                ),
            ),
            provider_name=self.name,
            logger=logger,
            max_retries=self.max_retries,
        )

        content = response.text
        if not content:
            raise VisionError("Vision provider returned an empty response.")

        try:
            payload = parse_json_object(content)
        except (json.JSONDecodeError, ValueError) as exc:
            logger.error("Provider returned malformed JSON: %s", content[:300])
            raise VisionError("Vision provider returned malformed JSON.") from exc

        try:
            return StyleAnalysis.model_validate(payload)
        except Exception as exc:
            logger.error("Provider output failed validation: %s", exc)
            raise VisionError("Vision provider output failed validation.") from exc

    async def compare_styles(
        self,
        *,
        image_a: bytes | None,
        mime_a: str | None,
        image_b: bytes,
        mime_b: str,
        analysis_a: StyleAnalysis,
        analysis_b: StyleAnalysis,
    ) -> ComparisonResult:
        context = (
            "Compare the visual style of these two reference images. "
            "Their individual analyses are provided below — use them plus the "
            "images themselves. Return the JSON exactly per the schema.\n\n"
            f"ANALYSIS A:\n{analysis_a.model_dump_json(indent=2)}\n\n"
            f"ANALYSIS B:\n{analysis_b.model_dump_json(indent=2)}"
        )
        contents: list = []
        if image_a is not None and mime_a:
            contents.append(types.Part.from_bytes(data=image_a, mime_type=mime_a))
        contents.append(types.Part.from_bytes(data=image_b, mime_type=mime_b))
        contents.append(context)
        response = await call_with_retry(
            lambda: self._client.aio.models.generate_content(
                model=self.model,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=COMPARISON_SYSTEM_PROMPT,
                    response_mime_type="application/json",
                    response_schema=ComparisonResult,
                    max_output_tokens=8192,
                ),
            ),
            provider_name=self.name,
            logger=logger,
            max_retries=self.max_retries,
        )

        content = response.text
        if not content:
            raise VisionError("Vision provider returned an empty response.")

        try:
            payload = parse_json_object(content)
        except (json.JSONDecodeError, ValueError) as exc:
            logger.error("Provider returned malformed JSON: %s", content[:300])
            raise VisionError("Vision provider returned malformed JSON.") from exc

        try:
            return ComparisonResult.model_validate(payload)
        except Exception as exc:
            logger.error("Provider output failed validation: %s", exc)
            raise VisionError("Vision provider output failed validation.") from exc
