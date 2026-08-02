"""End-to-end tests for the Compare Styles endpoints."""

from tests.conftest import make_token, png_bytes


def _headers(user: str | None = "user-123") -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token(user)}"}


def _files():
    return {
        "file_a": ("a.png", png_bytes(), "image/png"),
        "file_b": ("b.png", png_bytes(), "image/png"),
    }


def _seed_saved_analysis(client, *, user: str = "user-123") -> str:
    """Persist a saved analysis for the user; returns its id."""
    resp = client.post(
        "/api/analyze",
        files={"file": ("saved.png", png_bytes(), "image/png")},
        headers=_headers(user),
    )
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


def _seed_imported_analysis(client, *, user: str = "user-123") -> str:
    """Persist a metadata-only analysis (no stored image, like a guest import)."""
    resp = client.post(
        "/api/analyses/import",
        headers=_headers(user),
        json={
            "items": [
                {
                    "style_name": "Imported Retro",
                    "style_category": "Illustration",
                    "style_summary": "Imported from a guest session.",
                    "generated_prompt": "retro poster",
                }
            ]
        },
    )
    assert resp.status_code == 200, resp.text
    items = client.get("/api/history", headers=_headers(user)).json()
    return next(i["id"] for i in items if i["style_name"] == "Imported Retro")


def _saved_files(saved_id: str):
    return {
        "file": ("new.png", png_bytes(), "image/png"),
        "saved_analysis_id": (None, saved_id),
    }


def test_compare_returns_full_contract(client) -> None:
    resp = client.post("/api/compare", files=_files(), headers=_headers())
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["similarity_score"] == 42.0
    assert body["id"]
    assert body["ai_provider"] == "openai"
    # Both analyses present with their own contract fields.
    assert body["style_a"]["style_name"] == "Cyberpunk Poster"
    assert body["style_b"]["style_name"] == "Cyberpunk Poster"
    assert body["style_a"]["style_dna"]["color_palette"] == ["#0f172a", "#e879f9", "#22d3ee"]
    # Ten dimension rows, with similar flags and per-dimension scores.
    dims = body["dimensions"]
    assert len(dims) == 10
    assert dims[0]["key"] == "color_palette"
    assert dims[0]["similar"] is True
    assert dims[0]["similarity"] == 92.0
    assert dims[1]["key"] == "lighting"
    assert dims[1]["similar"] is False
    assert dims[1]["similarity"] == 18.0
    # Every dimension carries a clamped 0-100 score.
    for d in dims:
        assert 0 <= d["similarity"] <= 100
    # Summary + merged prompt.
    assert body["ai_summary"]
    assert body["merged_prompt"]
    assert body["negative_prompt"]
    # Both image URLs resolved.
    assert body["image_url_a"].startswith("https://signed.example/")
    assert body["image_url_b"].startswith("https://signed.example/")


def test_compare_requires_auth(client) -> None:
    resp = client.post("/api/compare", files=_files())
    assert resp.status_code == 401


def test_compare_rejects_bad_token(client) -> None:
    resp = client.post(
        "/api/compare",
        files=_files(),
        headers={"Authorization": "Bearer garbage"},
    )
    assert resp.status_code == 401


def test_compare_rejects_invalid_second_file(client) -> None:
    resp = client.post(
        "/api/compare",
        files={
            "file_a": ("a.png", png_bytes(), "image/png"),
            "file_b": ("b.gif", b"GIF89a", "image/gif"),
        },
        headers=_headers(),
    )
    assert resp.status_code == 415


def test_compare_enforces_daily_limit(client, fake_store) -> None:
    fake_store._today_count = 15
    resp = client.post("/api/compare", files=_files(), headers=_headers())
    assert resp.status_code == 429
    assert "Daily free limit" in resp.json()["detail"]
    assert resp.headers.get("X-Error-Code") == "user_rate_limit"


def test_compare_blocks_when_one_slot_short(client, fake_store) -> None:
    """A compare costs two analyses, so 14/15 used must still be blocked."""
    fake_store._today_count = 14
    resp = client.post("/api/compare", files=_files(), headers=_headers())
    assert resp.status_code == 429


def test_compare_allows_two_slots_free(client, fake_store) -> None:
    fake_store._today_count = 13
    resp = client.post("/api/compare", files=_files(), headers=_headers())
    assert resp.status_code == 201


def test_pro_user_skips_limit(client, fake_store) -> None:
    fake_store._today_count = 15
    fake_store.pro_users.add("user-123")
    resp = client.post("/api/compare", files=_files(), headers=_headers())
    assert resp.status_code == 201


def test_provider_error_maps_to_422(client, fake_provider) -> None:
    from app.providers.base import VisionError

    fake_provider._error = VisionError("provider down")
    resp = client.post("/api/compare", files=_files(), headers=_headers())
    assert resp.status_code == 422


def test_compare_rolls_back_analyses_on_comparison_failure(client, fake_provider) -> None:
    """A failed comparison step deletes the two persisted analyses."""
    from app.providers.base import VisionError

    fake_provider._compare_error = VisionError("comparison failed")
    resp = client.post("/api/compare", files=_files(), headers=_headers())
    assert resp.status_code == 422
    # Both analyses were rolled back, so history is empty.
    history = client.get("/api/history", headers=_headers())
    assert history.status_code == 200
    assert history.json() == []


def test_comparison_history_list_and_get(client) -> None:
    created = client.post("/api/compare", files=_files(), headers=_headers())
    cid = created.json()["id"]

    listing = client.get("/api/comparisons", headers=_headers())
    assert listing.status_code == 200
    items = listing.json()
    assert any(item["id"] == cid for item in items)
    item = next(i for i in items if i["id"] == cid)
    assert item["style_name_a"] == "Cyberpunk Poster"
    assert item["style_name_b"] == "Cyberpunk Poster"
    assert item["similarity_score"] == 42.0

    detail = client.get(f"/api/comparisons/{cid}", headers=_headers())
    assert detail.status_code == 200
    assert detail.json()["id"] == cid
    assert detail.json()["style_a"]["style_name"] == "Cyberpunk Poster"
    assert detail.json()["merged_prompt"]


def test_comparison_history_404(client) -> None:
    resp = client.get("/api/comparisons/nope", headers=_headers())
    assert resp.status_code == 404


def test_delete_comparison(client) -> None:
    created = client.post("/api/compare", files=_files(), headers=_headers())
    cid = created.json()["id"]

    resp = client.delete(f"/api/comparisons/{cid}", headers=_headers())
    assert resp.status_code == 200
    assert resp.json()["deleted"] == cid

    gone = client.get(f"/api/comparisons/{cid}", headers=_headers())
    assert gone.status_code == 404


def test_delete_missing_comparison_404(client) -> None:
    resp = client.delete("/api/comparisons/nope", headers=_headers())
    assert resp.status_code == 404


def test_cannot_read_another_users_comparison(client) -> None:
    created = client.post("/api/compare", files=_files(), headers=_headers())
    cid = created.json()["id"]

    other = client.get(f"/api/comparisons/{cid}", headers=_headers("user-456"))
    assert other.status_code == 404


# ---------------- compare against a saved style ----------------


def test_compare_with_saved_reuses_saved_analysis(client, fake_provider) -> None:
    """New upload is analyzed; the saved style is reused without re-analysis."""
    saved_id = _seed_saved_analysis(client)
    calls_before = fake_provider.calls

    resp = client.post(
        "/api/compare/saved", files=_saved_files(saved_id), headers=_headers()
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["similarity_score"] == 42.0
    assert body["id"]
    # Exactly one NEW analysis ran (the saved style was not re-analyzed).
    assert fake_provider.calls == calls_before + 1
    assert body["style_a"]["style_name"] == "Cyberpunk Poster"
    assert body["style_b"]["style_name"] == "Cyberpunk Poster"
    assert len(body["dimensions"]) == 10
    assert body["merged_prompt"]
    # Saved style image URL resolved (it has a stored image).
    assert body["image_url_a"].startswith("https://signed.example/")
    assert body["image_url_b"].startswith("https://signed.example/")


def test_compare_with_saved_404_when_style_missing(client, fake_provider) -> None:
    resp = client.post(
        "/api/compare/saved",
        files=_saved_files("does-not-exist"),
        headers=_headers(),
    )
    assert resp.status_code == 404
    assert fake_provider.calls == 0


def test_compare_with_saved_404_when_style_belongs_to_other_user(client) -> None:
    other_id = _seed_saved_analysis(client, user="user-456")
    resp = client.post(
        "/api/compare/saved",
        files=_saved_files(other_id),
        headers=_headers(),
    )
    assert resp.status_code == 404


def test_compare_with_saved_enforces_daily_limit(client, fake_store) -> None:
    saved_id = _seed_saved_analysis(client)
    fake_store._today_count = 15
    resp = client.post(
        "/api/compare/saved", files=_saved_files(saved_id), headers=_headers()
    )
    assert resp.status_code == 429


def test_compare_with_saved_allows_at_limit_for_pro(client, fake_store) -> None:
    saved_id = _seed_saved_analysis(client)
    fake_store._today_count = 15
    fake_store.pro_users.add("user-123")
    resp = client.post(
        "/api/compare/saved", files=_saved_files(saved_id), headers=_headers()
    )
    assert resp.status_code == 201


def test_compare_with_saved_rolls_back_new_analysis_on_failure(
    client, fake_provider
) -> None:
    """If the comparison step fails, the newly persisted analysis is rolled back."""
    from app.providers.base import VisionError

    saved_id = _seed_saved_analysis(client)
    fake_provider._compare_error = VisionError("comparison failed")

    resp = client.post(
        "/api/compare/saved", files=_saved_files(saved_id), headers=_headers()
    )
    assert resp.status_code == 422

    history = client.get("/api/history", headers=_headers())
    assert history.status_code == 200
    # Only the seeded saved analysis remains; the new one was rolled back.
    assert len(history.json()) == 1


def test_compare_with_saved_rejects_invalid_upload(client) -> None:
    saved_id = _seed_saved_analysis(client)
    resp = client.post(
        "/api/compare/saved",
        files={
            "file": ("bad.gif", b"GIF89a", "image/gif"),
            "saved_analysis_id": (None, saved_id),
        },
        headers=_headers(),
    )
    assert resp.status_code == 415


def test_compare_with_saved_requires_auth(client) -> None:
    resp = client.post("/api/compare/saved", files=_saved_files("whatever"))
    assert resp.status_code == 401


def test_compare_with_saved_no_stored_image(client, fake_provider) -> None:
    """A saved style imported without an image still compares (analysis-only)."""
    saved_id = _seed_imported_analysis(client)
    calls_before = fake_provider.calls

    resp = client.post(
        "/api/compare/saved", files=_saved_files(saved_id), headers=_headers()
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["style_a"]["style_name"] == "Imported Retro"
    # The imported style has no image; the new upload was the only analysis.
    assert body["image_url_a"] is None
    assert fake_provider.calls == calls_before + 1
    assert len(body["dimensions"]) == 10
