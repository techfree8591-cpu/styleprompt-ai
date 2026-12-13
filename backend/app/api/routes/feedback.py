"""POST /api/feedback — lightweight validation-capture (always 201 on valid input)."""

import logging

from fastapi import APIRouter, Depends

from app.api.deps import get_store
from app.models.schemas import FeedbackCreate
from app.services.store import Store, SupabaseStore

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["feedback"])


@router.post("/feedback", status_code=201)
def submit_feedback(body: FeedbackCreate, store: Store = Depends(get_store)) -> dict:
    logger.info(
        "user_feedback",
        extra={
            "event": "user_feedback",
            "clarity_score": body.clarity_score,
            "favorite_feature": body.favorite_feature,
            "would_pay_pro": body.would_pay_pro,
            "confusion_or_bug": body.confusion_or_bug[:200],
            "contact_optional": body.contact_optional[:200],
        },
    )
    # Best-effort persistence; missing table/config must never fail the user.
    if isinstance(store, SupabaseStore):
        try:
            store._client.table("feedback").insert(body.model_dump()).execute()
        except Exception:
            logger.warning("feedback insert failed (table may not exist yet)", exc_info=True)
    return {"status": "received"}
