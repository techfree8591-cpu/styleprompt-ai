"""Tests for local dev mode: the no-Supabase fallback (LocalStore + dev auth)."""

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.providers.base import VisionProvider
from app.services.store import LocalStore, create_store
from tests.conftest import SAMPLE_ANALYSIS, SAMPLE_COMPARISON, png_bytes


class _FakeProvider(VisionProvider):
    name = "gemini"

    async def analyze_style(self, image_bytes: bytes, mime_type: str):
        return SAMPLE_ANALYSIS

    async def compare_styles(
        self,
        *,
        image_a: bytes,
        mime_a: str,
        image_b: bytes,
        mime_b: str,
        analysis_a,
        analysis_b,
    ):
        return SAMPLE_COMPARISON


def test_create_store_returns_local_when_supabase_missing(tmp_path) -> None:
    settings = Settings(
        local_uploads_dir=str(tmp_path / "uploads"),
        local_store_file=str(tmp_path / "store.json"),
    )
    assert isinstance(create_store(settings), LocalStore)


def test_create_store_returns_supabase_when_configured(settings) -> None:
    from app.services.store import SupabaseStore

    assert isinstance(create_store(settings), SupabaseStore)


def test_local_store_roundtrip_and_persistence(tmp_path) -> None:
    uploads = str(tmp_path / "uploads")
    store_file = str(tmp_path / "store.json")

    store = LocalStore(uploads_dir=uploads, store_file=store_file)
    path = store.upload_image("u1", b"\x89PNG\r\n\x1a\nfake", "image/png", ".png")
    assert store.signed_url(path) == f"/uploads/{path}"

    row = store.insert_analysis(
        user_id="u1",
        image_path=path,
        style_name="Neon Poster",
        style_summary="s",
        style_dna={},
        generated_prompt="p",
        negative_prompt="n",
        ai_provider="gemini",
    )
    assert store.get_analysis("u1", row["id"]) is not None
    assert store.get_analysis("u2", row["id"]) is None

    store.set_favorite("u1", row["id"], True)
    assert store.list_analyses("u1")[0]["favorite"] is True
    assert store.count_analyses_today("u1") == 1
    assert store.get_plan("u1") == "free"

    # A new instance (simulating a restart) still sees the saved data.
    store2 = LocalStore(uploads_dir=uploads, store_file=store_file)
    assert store2.get_analysis("u1", row["id"]) is not None
    assert store2.list_analyses("u1")[0]["favorite"] is True


@pytest.fixture
def client_dev(tmp_path) -> TestClient:
    from app.api import deps
    from app.main import app

    dev_settings = Settings(
        gemini_api_key="gemini-key",
        local_uploads_dir=str(tmp_path / "uploads"),
        local_store_file=str(tmp_path / "store.json"),
    )
    app.dependency_overrides[deps.get_settings] = lambda: dev_settings
    app.dependency_overrides[deps.get_provider] = lambda: _FakeProvider()
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def test_dev_auth_requires_bearer(client_dev) -> None:
    resp = client_dev.get("/api/history")
    assert resp.status_code == 401


def test_dev_mode_analyze_flow(client_dev) -> None:
    resp = client_dev.post(
        "/api/analyze",
        files={"file": ("ref.png", png_bytes(), "image/png")},
        headers={"Authorization": "Bearer dev-token"},
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["style_name"] == SAMPLE_ANALYSIS.style_name
    assert body["image_url"].startswith("/uploads/")
    assert body["generated_prompt"]

    # History + detail + favorites + limits all work through the local store.
    history = client_dev.get("/api/history", headers={"Authorization": "Bearer dev-token"})
    assert history.status_code == 200
    assert len(history.json()) == 1

    detail = client_dev.get(
        f"/api/analyses/{body['id']}", headers={"Authorization": "Bearer dev-token"}
    )
    assert detail.status_code == 200

    fav = client_dev.post(
        f"/api/analyses/{body['id']}/favorite",
        json={"favorite": True},
        headers={"Authorization": "Bearer dev-token"},
    )
    assert fav.status_code == 200
    assert fav.json()["favorite"] is True

    limits = client_dev.get("/api/limits", headers={"Authorization": "Bearer dev-token"})
    assert limits.status_code == 200
    assert limits.json()["plan"] == "free"
    assert limits.json()["used_today"] == 1

    # Style-library actions work through the local store too.
    headers = {"Authorization": "Bearer dev-token"}
    renamed = client_dev.patch(
        f"/api/analyses/{body['id']}", json={"style_name": "Renamed Local"}, headers=headers
    )
    assert renamed.status_code == 200
    assert renamed.json()["style_name"] == "Renamed Local"

    # Compare flow works through the local store too.
    cmp = client_dev.post(
        "/api/compare",
        files={
            "file_a": ("a.png", png_bytes(), "image/png"),
            "file_b": ("b.png", png_bytes(), "image/png"),
        },
        headers=headers,
    )
    assert cmp.status_code == 201
    assert cmp.json()["similarity_score"] == SAMPLE_COMPARISON.similarity_score
    assert cmp.json()["merged_prompt"]
    cid = cmp.json()["id"]

    history = client_dev.get("/api/comparisons", headers=headers)
    assert history.status_code == 200
    assert any(item["id"] == cid for item in history.json())

    detail = client_dev.get(f"/api/comparisons/{cid}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["style_a"]["style_name"] == SAMPLE_ANALYSIS.style_name

    deleted_cmp = client_dev.delete(f"/api/comparisons/{cid}", headers=headers)
    assert deleted_cmp.status_code == 200

    dup = client_dev.post(f"/api/analyses/{body['id']}/duplicate", headers=headers)
    assert dup.status_code == 200
    assert dup.json()["style_name"] == "Renamed Local (copy)"
    assert dup.json()["image_url"].startswith("/uploads/")

    imp = client_dev.post(
        "/api/analyses/import",
        json={"items": [{"style_name": "Guest Import", "generated_prompt": "g"}]},
        headers=headers,
    )
    assert imp.status_code == 200
    assert imp.json()["imported"] == 1

    deleted = client_dev.delete(f"/api/analyses/{body['id']}", headers=headers)
    assert deleted.status_code == 200
    assert client_dev.get(f"/api/analyses/{body['id']}", headers=headers).status_code == 404
