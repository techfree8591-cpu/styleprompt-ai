"""Application settings loaded from environment variables.

Secrets live only in backend/.env — never in the frontend bundle.
"""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # --- AI provider (server-only) ---
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    gemini_image_model: str = "gemini-2.5-flash-image"
    free_daily_generations: int = 2
    dev_unlimited: bool = False
    openai_api_key: str = ""
    openai_model: str = "gpt-4o"

    # --- Supabase (server-only) ---
    supabase_url: str = ""
    supabase_service_role_key: str = ""
    supabase_jwt_secret: str = ""

    # --- App behavior ---
    cors_origins: str = "http://localhost:5173"
    max_upload_bytes: int = 10 * 1024 * 1024  # 10 MB
    daily_free_limit: int = 15
    storage_bucket: str = "uploaded-images"
    signed_url_expiry_seconds: int = 3600

    # --- Local dev mode (used only when Supabase is NOT configured) ---
    local_uploads_dir: str = ".local-data/uploads"
    local_store_file: str = ".local-data/store.json"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def is_ai_configured(self) -> bool:
        return bool(self.gemini_api_key or self.openai_api_key)

    @property
    def is_supabase_configured(self) -> bool:
        return bool(self.supabase_url and self.supabase_service_role_key)


@lru_cache
def get_settings() -> Settings:
    return Settings()
