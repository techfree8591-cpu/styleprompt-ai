"""History, detail, favorites, style-library actions, and usage-limit endpoints."""

from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import get_current_user, get_settings, get_store
from app.core.config import Settings
from app.models.schemas import (
    AnalyzeResponse,
    FavoriteRequest,
    HistoryItem,
    ImportAnalysesRequest,
    ImportResponse,
    LimitsResponse,
    RenameRequest,
)
from app.services.image_gen import generations_used
from app.services.store import Store

router = APIRouter(prefix="/api", tags=["history"])


def _split_dna(row: dict) -> tuple[dict, dict | None]:
    """model_prompts is stored inside style_dna JSONB; split it back out."""
    dna = dict(row.get("style_dna") or {})
    return dna, dna.pop("model_prompts", None)


def _row_to_history_item(row: dict) -> HistoryItem:
    return HistoryItem(
        id=row["id"],
        image_url=row.get("image_url"),
        style_name=row["style_name"],
        style_category=row.get("style_category", "Other"),
        style_summary=row.get("style_summary", ""),
        ai_provider=row.get("ai_provider", ""),
        favorite=bool(row.get("favorite", False)),
        created_at=row["created_at"],
    )


@router.get("/history", response_model=list[HistoryItem])
def list_history(
    user_id: str = Depends(get_current_user),
    store: Store = Depends(get_store),
) -> list[HistoryItem]:
    rows = store.list_analyses(user_id)
    items: list[HistoryItem] = []
    for row in rows:
        row["image_url"] = store.signed_url(row["image_path"])
        items.append(_row_to_history_item(row))
    return items


@router.get("/analyses/{analysis_id}", response_model=AnalyzeResponse)
def get_analysis(
    analysis_id: str,
    user_id: str = Depends(get_current_user),
    store: Store = Depends(get_store),
) -> AnalyzeResponse:
    row = store.get_analysis(user_id, analysis_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    dna, model_prompts = _split_dna(row)
    return AnalyzeResponse(
        id=row["id"],
        image_url=store.signed_url(row["image_path"]),
        ai_provider=row.get("ai_provider", ""),
        style_name=row["style_name"],
        style_category=row.get("style_category", "Other"),
        style_summary=row.get("style_summary", ""),
        style_dna=dna,
        model_prompts=model_prompts,
        generated_prompt=row.get("generated_prompt", ""),
        negative_prompt=row.get("negative_prompt", ""),
        favorite=bool(row.get("favorite", False)),
        created_at=row.get("created_at"),
    )


@router.post("/analyses/{analysis_id}/favorite", response_model=dict)
def set_favorite(
    analysis_id: str,
    body: FavoriteRequest,
    user_id: str = Depends(get_current_user),
    store: Store = Depends(get_store),
) -> dict:
    try:
        store.set_favorite(user_id, analysis_id, body.favorite)
    except KeyError:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    return {"ok": True, "favorite": body.favorite}


@router.delete("/analyses/{analysis_id}", response_model=dict)
def delete_analysis(
    analysis_id: str,
    user_id: str = Depends(get_current_user),
    store: Store = Depends(get_store),
) -> dict:
    if not store.delete_analysis(user_id, analysis_id):
        raise HTTPException(status_code=404, detail="Analysis not found.")
    return {"ok": True, "deleted": analysis_id}


@router.patch("/analyses/{analysis_id}", response_model=dict)
def rename_analysis(
    analysis_id: str,
    body: RenameRequest,
    user_id: str = Depends(get_current_user),
    store: Store = Depends(get_store),
) -> dict:
    if not store.rename_analysis(user_id, analysis_id, body.style_name):
        raise HTTPException(status_code=404, detail="Analysis not found.")
    return {"ok": True, "style_name": body.style_name}


@router.post("/analyses/{analysis_id}/duplicate", response_model=AnalyzeResponse)
def duplicate_analysis(
    analysis_id: str,
    user_id: str = Depends(get_current_user),
    store: Store = Depends(get_store),
) -> AnalyzeResponse:
    row = store.duplicate_analysis(user_id, analysis_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    dna, model_prompts = _split_dna(row)
    return AnalyzeResponse(
        id=row["id"],
        image_url=store.signed_url(row["image_path"]),
        ai_provider=row.get("ai_provider", ""),
        style_name=row["style_name"],
        style_category=row.get("style_category", "Other"),
        style_summary=row.get("style_summary", ""),
        style_dna=dna,
        model_prompts=model_prompts,
        generated_prompt=row.get("generated_prompt", ""),
        negative_prompt=row.get("negative_prompt", ""),
        favorite=False,
        created_at=row.get("created_at"),
    )


@router.post("/analyses/import", response_model=ImportResponse)
def import_analyses(
    body: ImportAnalysesRequest,
    user_id: str = Depends(get_current_user),
    store: Store = Depends(get_store),
) -> ImportResponse:
    """Import guest-session analyses into an account (metadata only, no images)."""
    if not body.items:
        return ImportResponse(imported=0)
    items = []
    for item in body.items:
        data = item.model_dump(exclude_none=True)
        if data.get("model_prompts"):
            data.setdefault("style_dna", {})["model_prompts"] = data.pop("model_prompts")
        items.append(data)
    imported = store.import_analyses(user_id, items)
    return ImportResponse(imported=imported)


@router.get("/limits", response_model=LimitsResponse)
def get_limits(
    user_id: str = Depends(get_current_user),
    store: Store = Depends(get_store),
    settings: Settings = Depends(get_settings),
) -> LimitsResponse:
    plan = store.get_plan(user_id)
    gen_used = generations_used(user_id)
    gen_limit = 0 if settings.dev_unlimited else settings.free_daily_generations
    if plan == "pro":
        return LimitsResponse(
            plan="pro", daily_limit=0, used_today=0, unlimited=True,
            generations_used=gen_used, generations_limit=0,
        )
    used = store.count_analyses_today(user_id)
    return LimitsResponse(
        plan="free",
        daily_limit=settings.daily_free_limit,
        used_today=used,
        unlimited=False,
        generations_used=gen_used,
        generations_limit=gen_limit,
    )
