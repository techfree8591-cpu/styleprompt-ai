"""Collections endpoints: create, list, rename, delete, and add/remove styles."""

from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import get_current_user, get_store
from app.models.schemas import (
    Collection,
    CollectionCreate,
    CollectionRename,
    CollectionStyleRequest,
)
from app.services.store import Store

router = APIRouter(prefix="/api", tags=["collections"])


def _to_model(row: dict) -> Collection:
    return Collection(
        id=row["id"],
        name=row["name"],
        created_at=row.get("created_at"),
        style_count=int(row.get("style_count", 0)),
    )


@router.get("/collections", response_model=list[Collection])
def list_collections(
    user_id: str = Depends(get_current_user),
    store: Store = Depends(get_store),
) -> list[Collection]:
    return [_to_model(row) for row in store.list_collections(user_id)]


@router.post("/collections", response_model=Collection, status_code=201)
def create_collection(
    body: CollectionCreate,
    user_id: str = Depends(get_current_user),
    store: Store = Depends(get_store),
) -> Collection:
    return _to_model(store.create_collection(user_id, body.name.strip()))


@router.patch("/collections/{collection_id}", response_model=dict)
def rename_collection(
    collection_id: str,
    body: CollectionRename,
    user_id: str = Depends(get_current_user),
    store: Store = Depends(get_store),
) -> dict:
    if not store.rename_collection(user_id, collection_id, body.name.strip()):
        raise HTTPException(status_code=404, detail="Collection not found.")
    return {"ok": True, "name": body.name.strip()}


@router.delete("/collections/{collection_id}", response_model=dict)
def delete_collection(
    collection_id: str,
    user_id: str = Depends(get_current_user),
    store: Store = Depends(get_store),
) -> dict:
    if not store.delete_collection(user_id, collection_id):
        raise HTTPException(status_code=404, detail="Collection not found.")
    return {"ok": True, "deleted": collection_id}


@router.post("/collections/{collection_id}/styles", response_model=dict)
def add_to_collection(
    collection_id: str,
    body: CollectionStyleRequest,
    user_id: str = Depends(get_current_user),
    store: Store = Depends(get_store),
) -> dict:
    if not store.add_to_collection(user_id, collection_id, body.analysis_id):
        raise HTTPException(status_code=404, detail="Collection or style not found.")
    return {"ok": True}


@router.delete("/collections/{collection_id}/styles/{analysis_id}", response_model=dict)
def remove_from_collection(
    collection_id: str,
    analysis_id: str,
    user_id: str = Depends(get_current_user),
    store: Store = Depends(get_store),
) -> dict:
    if not store.remove_from_collection(user_id, collection_id, analysis_id):
        raise HTTPException(status_code=404, detail="Collection not found.")
    return {"ok": True}
