"""Tests for history, detail, favorites, and limits endpoints."""

from tests.conftest import make_token


def _headers(user: str = "user-123") -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token(user)}"}


def test_empty_history(client) -> None:
    resp = client.get("/api/history", headers=_headers())
    assert resp.status_code == 200
    assert resp.json() == []


def test_history_after_analyze(client) -> None:
    client.post("/api/analyze", files={"file": ("ref.png", b"\x89PNG\r\n\x1a\nfake", "image/png")}, headers=_headers())
    resp = client.get("/api/history", headers=_headers())
    assert resp.status_code == 200
    items = resp.json()
    assert len(items) == 1
    assert items[0]["style_name"] == "Cyberpunk Poster"
    assert items[0]["favorite"] is False


def test_analyze_then_get_detail_and_favorite(client) -> None:
    created = client.post(
        "/api/analyze", files={"file": ("ref.png", b"\x89PNG\r\n\x1a\nfake", "image/png")}, headers=_headers()
    ).json()
    analysis_id = created["id"]

    detail = client.get(f"/api/analyses/{analysis_id}", headers=_headers())
    assert detail.status_code == 200
    assert detail.json()["style_name"] == "Cyberpunk Poster"

    fav = client.post(f"/api/analyses/{analysis_id}/favorite", json={"favorite": True}, headers=_headers())
    assert fav.status_code == 200
    assert fav.json()["favorite"] is True

    history = client.get("/api/history", headers=_headers()).json()
    assert history[0]["favorite"] is True

    unfav = client.post(f"/api/analyses/{analysis_id}/favorite", json={"favorite": False}, headers=_headers())
    assert unfav.status_code == 200
    assert client.get("/api/history", headers=_headers()).json()[0]["favorite"] is False


def test_style_library_actions(client) -> None:
    created = client.post(
        "/api/analyze", files={"file": ("ref.png", b"\x89PNG\r\n\x1a\nfake", "image/png")}, headers=_headers()
    ).json()
    analysis_id = created["id"]

    # Rename
    renamed = client.patch(
        f"/api/analyses/{analysis_id}", json={"style_name": "Renamed Style"}, headers=_headers()
    )
    assert renamed.status_code == 200
    assert renamed.json()["style_name"] == "Renamed Style"

    # Duplicate
    dup = client.post(f"/api/analyses/{analysis_id}/duplicate", headers=_headers())
    assert dup.status_code == 200
    assert dup.json()["style_name"] == "Renamed Style (copy)"
    assert dup.json()["id"] != analysis_id

    # Import (guest migration)
    imported = client.post(
        "/api/analyses/import",
        json={"items": [{"style_name": "Guest Style", "generated_prompt": "p", "style_dna": {}}]},
        headers=_headers(),
    )
    assert imported.status_code == 200
    assert imported.json()["imported"] == 1

    # Delete
    deleted = client.delete(f"/api/analyses/{analysis_id}", headers=_headers())
    assert deleted.status_code == 200
    assert client.get(f"/api/analyses/{analysis_id}", headers=_headers()).status_code == 404


def test_library_actions_404_for_unknown(client) -> None:
    assert client.delete("/api/analyses/nope", headers=_headers()).status_code == 404
    assert client.patch("/api/analyses/nope", json={"style_name": "x"}, headers=_headers()).status_code == 404
    assert client.post("/api/analyses/nope/duplicate", headers=_headers()).status_code == 404


def test_users_cannot_see_each_others_analyses(client) -> None:
    created = client.post(
        "/api/analyze", files={"file": ("ref.png", b"\x89PNG\r\n\x1a\nfake", "image/png")}, headers=_headers("user-123")
    ).json()
    other = client.get(f"/api/analyses/{created['id']}", headers=_headers("user-456"))
    assert other.status_code == 404


def test_limits_free_and_pro(client, fake_store) -> None:
    fake_store._today_count = 2
    resp = client.get("/api/limits", headers=_headers())
    assert resp.status_code == 200
    body = resp.json()
    assert body["plan"] == "free"
    assert body["daily_limit"] == 15
    assert body["used_today"] == 2
    assert body["unlimited"] is False

    fake_store.pro_users.add("user-123")
    resp = client.get("/api/limits", headers=_headers())
    assert resp.json()["plan"] == "pro"
    assert resp.json()["unlimited"] is True


def test_health_endpoint(client) -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["ai_configured"] is True
    assert body["supabase_configured"] is True
