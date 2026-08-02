"""Profile endpoints: GET /api/profile and PATCH /api/profile."""

from fastapi import APIRouter, Depends

from app.api.deps import get_current_user, get_store
from app.models.schemas import Profile, ProfileUpdate
from app.services.store import Store

router = APIRouter(prefix="/api", tags=["profile"])


@router.get("/profile", response_model=Profile)
def get_profile(
    user_id: str = Depends(get_current_user),
    store: Store = Depends(get_store),
) -> Profile:
    row = store.get_profile(user_id)
    if row is None:
        # No stored profile yet — return a default shell (fresh account).
        return Profile(id=user_id)
    return Profile(**row)


@router.patch("/profile", response_model=Profile)
def update_profile(
    body: ProfileUpdate,
    user_id: str = Depends(get_current_user),
    store: Store = Depends(get_store),
) -> Profile:
    row = store.update_profile(user_id, body.model_dump(exclude_unset=True))
    return Profile(**row)
