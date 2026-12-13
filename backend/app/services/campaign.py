"""Deterministic batch campaign synthesis — no AI call, no quota cost.

Each asset prompt = new subject + the locked base prompt + an explicit
style-lock suffix built from Style DNA, so palette/lighting/camera survive
even when the base prompt text is thin.
"""

from app.models.schemas import BatchCampaignRequest, BatchCampaignResponse, CampaignAssetPrompt


def _join(value: object) -> str:
    return ", ".join(str(v) for v in value) if isinstance(value, list) else str(value or "")


def _style_lock(dna: dict) -> str:
    parts = [
        ("palette", _join(dna.get("color_palette"))),
        ("lighting", _join(dna.get("lighting"))),
        ("camera", _join(dna.get("camera"))),
        ("composition", _join(dna.get("composition"))),
        ("textures", _join(dna.get("textures"))),
        ("mood", _join(dna.get("mood"))),
        ("typography", _join(dna.get("typography"))),
        ("visual effects", _join(dna.get("visual_effects"))),
        ("art movement", _join(dna.get("art_movement"))),
        ("design language", _join(dna.get("design_language"))),
    ]
    return "; ".join(f"{k} {v}" for k, v in parts if v)


def build_campaign(req: BatchCampaignRequest) -> BatchCampaignResponse:
    mp = req.model_prompts
    base = ""
    if req.target_model != "universal" and mp:
        base = getattr(mp, req.target_model, "") or ""
    base = base or req.base_prompt
    lock = _style_lock(req.style_dna or {})

    assets = []
    for subject in req.subjects:
        prompt = f"{subject}: {base}"
        if lock:
            prompt += f" Style lock: {lock}."
        if req.target_model == "midjourney" and "--v 6.1 --style raw" not in prompt:
            prompt += " --v 6.1 --style raw"
        assets.append(
            CampaignAssetPrompt(subject=subject, prompt=prompt, negative_prompt=req.negative_prompt)
        )
    return BatchCampaignResponse(
        style_name=req.style_name, target_model=req.target_model, assets=assets
    )
