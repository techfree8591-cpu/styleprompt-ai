"""Provider factory — the single place new providers get registered.

Current mapping: GEMINI_API_KEY set → GeminiVisionProvider (primary).
Fallback: OPENAI_API_KEY set → OpenAIVisionProvider.
Future: ANTHROPIC_API_KEY → ClaudeVisionProvider.
"""

from app.core.config import Settings
from app.providers.base import VisionError, VisionProvider
from app.providers.gemini_provider import GeminiVisionProvider
from app.providers.openai_provider import OpenAIVisionProvider


def create_vision_provider(settings: Settings) -> VisionProvider:
    """Instantiate the provider configured by the environment."""
    if settings.gemini_api_key:
        return GeminiVisionProvider(api_key=settings.gemini_api_key, model=settings.gemini_model)
    if settings.openai_api_key:
        return OpenAIVisionProvider(api_key=settings.openai_api_key, model=settings.openai_model)
    raise VisionError("No AI provider configured. Set GEMINI_API_KEY in backend/.env.")
