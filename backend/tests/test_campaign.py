"""Tests for POST /api/campaign/batch (deterministic, no auth/quota)."""


def _payload(**over):
    body = {
        "style_name": "Cyberpunk Poster",
        "style_dna": {
            "color_palette": ["#0f172a", "#e879f9"],
            "lighting": "cyan rim light",
            "camera": "35mm shallow DOF",
            "mood": ["dark", "neon"],
        },
        "base_prompt": "A subject in neon light, cinematic grain",
        "negative_prompt": "blurry, watermark",
        "subjects": ["matte black coffee tumbler", "website hero banner", "Instagram story background"],
    }
    body.update(over)
    return body


def test_campaign_universal_has_subject_and_style_lock(client) -> None:
    resp = client.post("/api/campaign/batch", json=_payload())
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["target_model"] == "universal"
    assert len(body["assets"]) == 3
    first = body["assets"][0]
    assert first["subject"] == "matte black coffee tumbler"
    assert "matte black coffee tumbler" in first["prompt"]
    assert "#0f172a" in first["prompt"] and "cyan rim light" in first["prompt"]
    assert first["negative_prompt"] == "blurry, watermark"


def test_campaign_midjourney_uses_model_prompt_and_flags(client) -> None:
    resp = client.post(
        "/api/campaign/batch",
        json=_payload(
            target_model="midjourney",
            model_prompts={"midjourney": "neon keywords, rim light", "flux": "", "ideogram": "", "gpt_image": ""},
        ),
    )
    assert resp.status_code == 200, resp.text
    prompt = resp.json()["assets"][1]["prompt"]
    assert "neon keywords" in prompt
    assert prompt.endswith("--v 6.1 --style raw")


def test_campaign_flux_target(client) -> None:
    resp = client.post(
        "/api/campaign/batch",
        json=_payload(target_model="flux", model_prompts={"midjourney": "", "flux": "FLUX BASE", "ideogram": "", "gpt_image": ""}),
    )
    assert resp.status_code == 200, resp.text
    assert "FLUX BASE" in resp.json()["assets"][0]["prompt"]


def test_campaign_rejects_empty_and_too_many_subjects(client) -> None:
    assert client.post("/api/campaign/batch", json=_payload(subjects=[])).status_code == 422
    assert client.post("/api/campaign/batch", json=_payload(subjects=["  "])).status_code == 422
    assert client.post("/api/campaign/batch", json=_payload(subjects=[f"s{i}" for i in range(11)])).status_code == 422
