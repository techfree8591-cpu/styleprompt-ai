"""Tests for POST /api/feedback."""

VALID = {
    "clarity_score": 4,
    "favorite_feature": "batch_campaign",
    "confusion_or_bug": "Was not sure about Image Studio credits",
    "would_pay_pro": "maybe",
    "contact_optional": "@artist_handle",
}


def test_feedback_valid_submission_returns_201(client) -> None:
    resp = client.post("/api/feedback", json=VALID)
    assert resp.status_code == 201, resp.text
    assert resp.json() == {"status": "received"}


def test_feedback_rejects_out_of_range_score(client) -> None:
    resp = client.post("/api/feedback", json={**VALID, "clarity_score": 6})
    assert resp.status_code == 422


def test_feedback_rejects_unknown_feature(client) -> None:
    resp = client.post("/api/feedback", json={**VALID, "favorite_feature": "nope"})
    assert resp.status_code == 422
