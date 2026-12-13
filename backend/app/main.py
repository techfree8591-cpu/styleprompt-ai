"""StylePrompt AI backend — FastAPI application entrypoint."""

import logging
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.routes import analyze, campaign, collections, compare, feedback, generate, health, history, profile
from app.core.config import get_settings
from app.core.logging import setup_logging

# Structured JSON logging for the whole process (auth, uploads, analysis,
# retries, comparisons, errors).
setup_logging()
logging.getLogger(__name__).info("backend.started", extra={"event": "startup"})

settings = get_settings()

app = FastAPI(
    title="StylePrompt AI API",
    description="Analyze an image's visual style and generate a reusable AI prompt.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    # The frontend reads this header to tell retryable provider errors apart
    # from user quota limits (needed for cross-origin deployments).
    expose_headers=["X-Error-Code"],
)

# Local dev mode: serve uploaded images from disk when Supabase is not in use.
# (When Supabase IS configured, image_url points at signed Supabase URLs instead.)
uploads_dir = Path(settings.local_uploads_dir)
uploads_dir.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=uploads_dir), name="uploads")

app.include_router(health.router)
app.include_router(analyze.router)
app.include_router(history.router)
app.include_router(compare.router)
app.include_router(profile.router)
app.include_router(collections.router)
app.include_router(campaign.router)
app.include_router(generate.router)
app.include_router(feedback.router)


@app.get("/", include_in_schema=False)
def root() -> dict:
    return {"app": "StylePrompt AI", "docs": "/docs", "health": "/api/health"}
