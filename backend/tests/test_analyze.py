"""End-to-end tests for POST /api/analyze."""

from app.providers.base import VisionError
from tests.conftest import make_token, png_bytes


def _headers(user: str | None = "user-123") -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token(user)}"}


def test_analyze_returns_full_contract(client) -> None:
    resp = client.post("/api/analyze", files={"file": ("ref.png", png_bytes(), "image/png")}, headers=_headers())
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["style_name"] == "Cyberpunk Poster"
    assert body["id"]
    assert body["image_url"].startswith("https://signed.example/")
    assert body["ai_provider"] == "openai"
    assert body["confidence_score"] == 0.93
    assert body["style_dna"]["color_palette"] == ["#0f172a", "#e879f9", "#22d3ee"]
    assert body["style_dna"]["mood"] == ["dark", "neon", "futuristic"]
    assert body["generated_prompt"]
    assert body["negative_prompt"]


def test_analyze_requires_auth(client) -> None:
    resp = client.post("/api/analyze", files={"file": ("ref.png", png_bytes(), "image/png")})
    assert resp.status_code == 401


def test_analyze_rejects_bad_token(client) -> None:
    resp = client.post(
        "/api/analyze",
        files={"file": ("ref.png", png_bytes(), "image/png")},
        headers={"Authorization": "Bearer garbage"},
    )
    assert resp.status_code == 401


def test_analyze_rejects_unsupported_extension(client) -> None:
    resp = client.post(
        "/api/analyze",
        files={"file": ("ref.gif", b"GIF89a", "image/gif")},
        headers=_headers(),
    )
    assert resp.status_code == 415


def test_analyze_rejects_fake_png(client) -> None:
    resp = client.post(
        "/api/analyze",
        files={"file": ("ref.png", b"not really a png", "image/png")},
        headers=_headers(),
    )
    assert resp.status_code == 415


def test_analyze_enforces_daily_limit(client, fake_store) -> None:
    fake_store._today_count = 15
    resp = client.post("/api/analyze", files={"file": ("ref.png", png_bytes(), "image/png")}, headers=_headers())
    assert resp.status_code == 429
    assert "Daily free limit" in resp.json()["detail"]
    # Machine-readable code so the UI doesn't auto-retry the daily limit.
    assert resp.headers.get("X-Error-Code") == "user_rate_limit"


def test_pro_user_skips_limit(client, fake_store) -> None:
    fake_store._today_count = 15
    fake_store.pro_users.add("user-123")
    resp = client.post("/api/analyze", files={"file": ("ref.png", png_bytes(), "image/png")}, headers=_headers())
    assert resp.status_code == 201


def test_provider_error_maps_to_422(client, fake_provider) -> None:
    fake_provider._error = VisionError("provider down")
    resp = client.post("/api/analyze", files={"file": ("ref.png", png_bytes(), "image/png")}, headers=_headers())
    assert resp.status_code == 422
    assert resp.headers.get("X-Error-Code") == "provider_error"


def test_provider_rate_limit_returns_busy_message_and_code(client, fake_provider) -> None:
    """A provider 429 is surfaced as a friendly busy message with a retryable code."""
    fake_provider._error = VisionError("429 rate limit reached", status_code=429)
    resp = client.post(
        "/api/analyze",
        files={"file": ("ref.png", png_bytes(), "image/png")},
        headers=_headers(),
    )
    assert resp.status_code == 429
    assert resp.headers.get("X-Error-Code") == "provider_rate_limit"
    assert "busy" in resp.json()["detail"].lower()
