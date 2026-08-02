"""Tests for profile and collections endpoints."""

from tests.conftest import make_token


def _headers(user: str = "user-123") -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token(user)}"}


def _create_analysis(client, user: str = "user-123") -> str:
    resp = client.post(
        "/api/analyze",
        files={"file": ("ref.png", b"\x89PNG\r\n\x1a\nfake", "image/png")},
        headers=_headers(user),
    )
    return resp.json()["id"]


# ---------------- profile ----------------


def test_profile_default_shell(client) -> None:
    resp = client.get("/api/profile", headers=_headers())
    assert resp.status_code == 200
    body = resp.json()
    assert body["id"] == "user-123"
    assert body["display_name"] == ""
    assert body["email"] == ""


def test_profile_update_and_get(client) -> None:
    resp = client.patch(
        "/api/profile",
        json={
            "display_name": "Ada Lovelace",
            "username": "ada",
            "country": "UK",
            "language": "en",
            "age": 36,
            "gender": "other",
            "bio": "Analyst.",
        },
        headers=_headers(),
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["display_name"] == "Ada Lovelace"
    assert body["username"] == "ada"
    assert body["country"] == "UK"
    assert body["language"] == "en"
    assert body["age"] == 36

    got = client.get("/api/profile", headers=_headers()).json()
    assert got["display_name"] == "Ada Lovelace"
    assert got["bio"] == "Analyst."


def test_profile_partial_update_keeps_other_fields(client) -> None:
    client.patch("/api/profile", json={"display_name": "Grace"}, headers=_headers())
    resp = client.patch("/api/profile", json={"country": "US"}, headers=_headers())
    assert resp.status_code == 200
    body = resp.json()
    assert body["display_name"] == "Grace"
    assert body["country"] == "US"


def test_profile_is_isolated_per_user(client) -> None:
    client.patch("/api/profile", json={"display_name": "Me"}, headers=_headers("user-123"))
    other = client.get("/api/profile", headers=_headers("user-456")).json()
    assert other["display_name"] == ""


# ---------------- collections ----------------


def test_collections_crud(client) -> None:
    created = client.post("/api/collections", json={"name": "Neon"}, headers=_headers())
    assert created.status_code == 201
    cid = created.json()["id"]

    listed = client.get("/api/collections", headers=_headers())
    assert listed.status_code == 200
    assert any(c["id"] == cid and c["name"] == "Neon" for c in listed.json())

    renamed = client.patch(
        f"/api/collections/{cid}", json={"name": "Neon Nights"}, headers=_headers()
    )
    assert renamed.status_code == 200
    assert renamed.json()["name"] == "Neon Nights"

    deleted = client.delete(f"/api/collections/{cid}", headers=_headers())
    assert deleted.status_code == 200
    assert client.get("/api/collections", headers=_headers()).json() == []


def test_collection_add_remove_styles(client) -> None:
    created = client.post("/api/collections", json={"name": "Collection"}, headers=_headers())
    cid = created.json()["id"]
    aid = _create_analysis(client)

    add = client.post(
        f"/api/collections/{cid}/styles", json={"analysis_id": aid}, headers=_headers()
    )
    assert add.status_code == 200

    listed = client.get("/api/collections", headers=_headers()).json()
    coll = next(c for c in listed if c["id"] == cid)
    assert coll["style_count"] == 1

    remove = client.delete(f"/api/collections/{cid}/styles/{aid}", headers=_headers())
    assert remove.status_code == 200
    listed = client.get("/api/collections", headers=_headers()).json()
    listed_coll = next(c for c in listed if c["id"] == cid)
    assert listed_coll["style_count"] == 0


def test_collection_ownership(client) -> None:
    created = client.post("/api/collections", json={"name": "Mine"}, headers=_headers("user-123"))
    cid = created.json()["id"]
    patch_resp = client.patch(
        f"/api/collections/{cid}",
        json={"name": "Nope"},
        headers=_headers("user-456"),
    )
    assert patch_resp.status_code == 404
    delete_resp = client.delete(f"/api/collections/{cid}", headers=_headers("user-456"))
    assert delete_resp.status_code == 404
    assert client.get("/api/collections", headers=_headers("user-456")).json() == []


def test_collection_cannot_add_others_style(client) -> None:
    aid = _create_analysis(client, user="user-123")
    created = client.post("/api/collections", json={"name": "C"}, headers=_headers("user-456"))
    cid = created.json()["id"]
    resp = client.post(
        f"/api/collections/{cid}/styles",
        json={"analysis_id": aid},
        headers=_headers("user-456"),
    )
    assert resp.status_code == 404
