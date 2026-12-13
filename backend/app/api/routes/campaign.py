"""POST /api/campaign/batch — deterministic multi-asset prompts from one locked style."""

from fastapi import APIRouter

from app.models.schemas import BatchCampaignRequest, BatchCampaignResponse
from app.services.campaign import build_campaign

router = APIRouter(prefix="/api", tags=["campaign"])


@router.post("/campaign/batch", response_model=BatchCampaignResponse)
def campaign_batch(body: BatchCampaignRequest) -> BatchCampaignResponse:
    # No auth/quota: pure text synthesis over data the client already has.
    return build_campaign(body)
