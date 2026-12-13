"""Tests for POST /api/generate with a fake image provider."""

import uuid

from app.api import deps
from app.core.config import Settings
from app.services.image_gen import ImageGenProvider
from tests.conftest import TEST_JWT_SECRET, make_token, png_bytes


class FakeImageProvider(ImageGenProvider):
    name = "fake-image"

    async def generate(self, *, prompt, subject_text, subject_image, subject_mime, aspect_ratio):
        return "aGVsbG8=", "image/png"  # fake b64 payload

def test_generate_text_only(client, settings: Settings) -> None:
    from app.main import app

    app.dependency_overrides[deps.get_image_provider] = lambda: FakeImageProvider()
    user = f"gen-{uuid.uuid4().hex[:8]}"
    resp = client.post(
        "/api/generate",
        data={"prompt": "neon style", "subject_text": "a sneaker", "aspect_ratio": "16:9"},
        headers={"Authorization": f"Bearer {make_token(user)}"},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["image_base64"] == "aGVsbG8="
    assert body["aspect_ratio"] == "16:9"
    assert body["generations_remaining"] == settings.free_daily_generations - 1
    assert "neon style" in body["applied_prompt"]


def test_generate_with_subject_image(client) -> None:
    from app.main import app

    app.dependency_overrides[deps.get_image_provider] = lambda: FakeImageProvider()
    user = f"gen-{uuid.uuid4().hex[:8]}"
    resp = client.post(
        "/api/generate",
        data={"prompt": "neon style"},
        files={"subject_image": ("photo.png", png_bytes(), "image/png")},
        headers={"Authorization": f"Bearer {make_token(user)}"},
    )
    assert resp.status_code == 200, resp.text


def test_generate_rejects_bad_subject_image(client) -> None:
    from app.main import app

    app.dependency_overrides[deps.get_image_provider] = lambda: FakeImageProvider()
    resp = client.post(
        "/api/generate",
        data={"prompt": "p"},
        files={"subject_image": ("x.gif", b"GIF89a", "image/gif")},
        headers={"Authorization": f"Bearer {make_token('gen-bad')}"},
    )
    assert resp.status_code == 415


def test_generate_daily_limit_enforced(client, settings: Settings) -> None:
    from app.main import app

    app.dependency_overrides[deps.get_image_provider] = lambda: FakeImageProvider()
    app.dependency_overrides[deps.get_settings] = lambda: Settings(
        openai_api_key="sk-test",
        supabase_url="https://example.supabase.co",
        supabase_service_role_key="svc-test",
        supabase_jwt_secret=TEST_JWT_SECRET,
        daily_free_limit=15,
        free_daily_generations=0,
    )
    resp = client.post(
        "/api/generate",
        data={"prompt": "p"},
        headers={"Authorization": f"Bearer {make_token('gen-zero')}"},
    )
    assert resp.status_code == 429
    assert resp.headers.get("X-Error-Code") == "user_rate_limit"
