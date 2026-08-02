"""OpenAI vision provider — the default for the MVP.

Uses OpenAI's structured outputs (strict JSON schema) so the backend receives
exactly the contract the frontend expects, with no fragile string parsing.
Transient failures (429 / 5xx / network) are retried by the shared
`call_with_retry` helper in `app.providers.base` (2s → 5s → 10s, max 3 retries).
"""

import base64
import json
import logging

from openai import AsyncOpenAI

from app.models.schemas import ComparisonResult, StyleAnalysis
from app.prompts.style_analysis import STYLE_ANALYSIS_JSON_SCHEMA, SYSTEM_PROMPT
from app.prompts.style_comparison import COMPARISON_JSON_SCHEMA, COMPARISON_SYSTEM_PROMPT
from app.providers.base import VisionError, VisionProvider, call_with_retry, parse_json_object

logger = logging.getLogger(__name__)


class OpenAIVisionProvider(VisionProvider):
    name = "openai"

    def __init__(self, api_key: str, model: str = "gpt-4o") -> None:
        if not api_key:
            raise VisionError("OPENAI_API_KEY is not configured on the backend.")
        self._client = AsyncOpenAI(api_key=api_key)
        self.model = model

    async def analyze_style(self, image_bytes: bytes, mime_type: str) -> StyleAnalysis:
        data_url = f"data:{mime_type};base64,{base64.b64encode(image_bytes).decode('ascii')}"

        response = await call_with_retry(
            lambda: self._client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {
                        "role": "user",
                        "content": [
                            {
                                "type": "text",
                                "text": (
                                    "Analyze the visual style of this reference image. "
                                    "Return the JSON exactly per the schema."
                                ),
                            },
                            {
                                "type": "image_url",
                                "image_url": {"url": data_url, "detail": "high"},
                            },
                        ],
                    },
                ],
                response_format={
                    "type": "json_schema",
                    "json_schema": {
                        "name": "style_analysis",
                        "description": "Structured visual style analysis",
                        "strict": True,
                        "schema": STYLE_ANALYSIS_JSON_SCHEMA,
                    },
                },
                max_tokens=8192,
            ),
            provider_name=self.name,
            logger=logger,
        )

        content = response.choices[0].message.content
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
        data_b = f"data:{mime_b};base64,{base64.b64encode(image_b).decode('ascii')}"
        context = (
            "Compare the visual style of these two reference images. "
            "Their individual analyses are provided below — use them plus the "
            "images themselves. Return the JSON exactly per the schema.\n\n"
            f"ANALYSIS A:\n{analysis_a.model_dump_json(indent=2)}\n\n"
            f"ANALYSIS B:\n{analysis_b.model_dump_json(indent=2)}"
        )

        user_content: list[dict] = [{"type": "text", "text": context}]
        if image_a is not None and mime_a:
            data_a = f"data:{mime_a};base64,{base64.b64encode(image_a).decode('ascii')}"
            user_content.append(
                {"type": "image_url", "image_url": {"url": data_a, "detail": "high"}}
            )
        user_content.append(
            {"type": "image_url", "image_url": {"url": data_b, "detail": "high"}}
        )

        response = await call_with_retry(
            lambda: self._client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "system", "content": COMPARISON_SYSTEM_PROMPT},
                    {"role": "user", "content": user_content},
                ],
                response_format={
                    "type": "json_schema",
                    "json_schema": {
                        "name": "style_comparison",
                        "description": "Structured visual style comparison",
                        "strict": True,
                        "schema": COMPARISON_JSON_SCHEMA,
                    },
                },
                max_tokens=8192,
            ),
            provider_name=self.name,
            logger=logger,
        )

        content = response.choices[0].message.content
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
