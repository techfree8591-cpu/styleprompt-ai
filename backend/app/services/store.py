"""Persistence layer.

Production uses Supabase (server-side, service role). When Supabase is not
configured (local dev), we fall back to a disk-backed LocalStore so the whole
app runs without any external services.

The service-role key is used ONLY here, on the backend. RLS policies still
enforce that users can only read their own rows; the service role bypasses RLS
for writes, so we always set user_id explicitly and never trust client input
for ownership.
"""

import json
import logging
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.core.config import Settings
from supabase import Client, create_client

logger = logging.getLogger(__name__)


class SupabaseStore:
    def __init__(self, settings: Settings) -> None:
        if not settings.is_supabase_configured:
            raise RuntimeError(
                "Supabase is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)."
            )
        self._client: Client = create_client(
            settings.supabase_url,
            settings.supabase_service_role_key,
        )
        self.bucket = settings.storage_bucket
        self.signed_url_expiry = settings.signed_url_expiry_seconds

    # ---------------- storage ----------------

    def upload_image(self, user_id: str, data: bytes, content_type: str, extension: str) -> str:
        """Upload to uploaded-images/{user_id}/{uuid}.{ext}; returns the storage path."""
        path = f"{user_id}/{uuid.uuid4().hex}{extension}"
        self._client.storage.from_(self.bucket).upload(
            path,
            data,
            {"content-type": content_type},
        )
        return path

    def signed_url(self, path: str) -> str | None:
        # Analyses imported without a stored image have an empty path.
        if not path:
            return None
        res = self._client.storage.from_(self.bucket).create_signed_url(
            path, self.signed_url_expiry
        )
        return str(res["signedURL"])

    def read_image(self, path: str) -> bytes:
        """Download raw bytes for a stored image path."""
        res = self._client.storage.from_(self.bucket).download(path)
        if isinstance(res, bytes):
            return res
        if hasattr(res, "read"):
            return res.read()
        return bytes(res)

    # ---------------- analyses ----------------

    def insert_analysis(
        self,
        *,
        user_id: str,
        image_path: str,
        style_name: str,
        style_summary: str,
        style_category: str = "Other",
        style_dna: dict[str, Any],
        generated_prompt: str,
        negative_prompt: str,
        ai_provider: str,
        confidence_score: float = 0.5,
    ) -> dict[str, Any]:
        row = (
            self._client.table("analyses")
            .insert(
                {
                    "user_id": user_id,
                    "image_path": image_path,
                    "style_name": style_name,
                    "style_summary": style_summary,
                    "style_category": style_category,
                    "style_dna": style_dna,
                    "generated_prompt": generated_prompt,
                    "negative_prompt": negative_prompt,
                    "ai_provider": ai_provider,
                    "confidence_score": confidence_score,
                }
            )
            .execute()
            .data[0]
        )
        return row

    def list_analyses(self, user_id: str, limit: int = 100) -> list[dict[str, Any]]:
        rows = (
            self._client.table("analyses")
            .select("*")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
            .data
        )
        fav_ids = self._favorite_ids(user_id)
        for row in rows:
            row["favorite"] = row["id"] in fav_ids
        return rows

    def get_analysis(self, user_id: str, analysis_id: str) -> dict[str, Any] | None:
        rows = (
            self._client.table("analyses")
            .select("*")
            .eq("id", analysis_id)
            .eq("user_id", user_id)
            .limit(1)
            .execute()
            .data
        )
        if not rows:
            return None
        row = rows[0]
        row["favorite"] = row["id"] in self._favorite_ids(user_id)
        return row

    def count_analyses_today(self, user_id: str) -> int:
        start = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
        rows = (
            self._client.table("analyses")
            .select("id")
            .eq("user_id", user_id)
            .gte("created_at", start.isoformat())
            .execute()
            .data
        )
        return len(rows)

    # ---------------- style library actions ----------------

    def delete_analysis(self, user_id: str, analysis_id: str) -> bool:
        """Delete an analysis owned by this user. Returns False if not found."""
        if self.get_analysis(user_id, analysis_id) is None:
            return False
        self._client.table("analyses").delete().eq("id", analysis_id).eq(
            "user_id", user_id
        ).execute()
        self._client.table("saved_styles").delete().eq("analysis_id", analysis_id).execute()
        return True

    def rename_analysis(self, user_id: str, analysis_id: str, style_name: str) -> bool:
        """Rename an analysis owned by this user. Returns False if not found."""
        if self.get_analysis(user_id, analysis_id) is None:
            return False
        self._client.table("analyses").update({"style_name": style_name}).eq("id", analysis_id).eq(
            "user_id", user_id
        ).execute()
        return True

    def duplicate_analysis(self, user_id: str, analysis_id: str) -> dict[str, Any] | None:
        """Clone an analysis (same image, ' (copy)' suffix). Returns the new row or None."""
        own = self.get_analysis(user_id, analysis_id)
        if own is None:
            return None
        return self.insert_analysis(
            user_id=user_id,
            image_path=own["image_path"],
            style_name=f"{own['style_name']} (copy)",
            style_summary=own.get("style_summary", ""),
            style_category=own.get("style_category", "Other"),
            style_dna=own.get("style_dna", {}),
            generated_prompt=own.get("generated_prompt", ""),
            negative_prompt=own.get("negative_prompt", ""),
            ai_provider=own.get("ai_provider", ""),
            confidence_score=own.get("confidence_score", 0.5),
        )

    def import_analyses(self, user_id: str, items: list[dict[str, Any]]) -> int:
        """Import guest-session analyses into an account (metadata only)."""
        for item in items:
            self.insert_analysis(
                user_id=user_id,
                image_path="",
                style_name=item["style_name"],
                style_summary=item.get("style_summary", ""),
                style_category=item.get("style_category", "Other"),
                style_dna=item.get("style_dna", {}),
                generated_prompt=item.get("generated_prompt", ""),
                negative_prompt=item.get("negative_prompt", ""),
                ai_provider=item.get("ai_provider", ""),
            )
        return len(items)

    # ---------------- saved styles ----------------

    def set_favorite(self, user_id: str, analysis_id: str, favorite: bool) -> None:
        # Row must belong to this user before we touch saved_styles.
        own = self.get_analysis(user_id, analysis_id)
        if own is None:
            raise KeyError("analysis not found")
        if favorite:
            (
                self._client.table("saved_styles")
                .upsert(
                    {"user_id": user_id, "analysis_id": analysis_id, "favorite": True},
                    on_conflict="user_id,analysis_id",
                )
                .execute()
            )
        else:
            (
                self._client.table("saved_styles")
                .delete()
                .eq("user_id", user_id)
                .eq("analysis_id", analysis_id)
                .execute()
            )

    def _favorite_ids(self, user_id: str) -> set[str]:
        try:
            rows = (
                self._client.table("saved_styles")
                .select("analysis_id")
                .eq("user_id", user_id)
                .eq("favorite", True)
                .execute()
                .data
            )
        except Exception:
            # Table may not exist on partially-provisioned projects — degrade.
            logger.warning("saved_styles lookup failed; treating as no favorites", exc_info=True)
            return set()
        return {r["analysis_id"] for r in rows}

    # ---------------- comparisons ----------------

    def insert_comparison(
        self,
        *,
        user_id: str,
        image_path_a: str,
        image_path_b: str,
        style_a: dict,
        style_b: dict,
        similarity_score: float,
        dimensions: list[dict],
        ai_summary: str,
        merged_prompt: str,
        negative_prompt: str,
        ai_provider: str,
    ) -> dict[str, Any]:
        return (
            self._client.table("comparisons")
            .insert(
                {
                    "user_id": user_id,
                    "image_path_a": image_path_a,
                    "image_path_b": image_path_b,
                    "style_a": style_a,
                    "style_b": style_b,
                    "similarity_score": similarity_score,
                    "dimensions": dimensions,
                    "ai_summary": ai_summary,
                    "merged_prompt": merged_prompt,
                    "negative_prompt": negative_prompt,
                    "ai_provider": ai_provider,
                }
            )
            .execute()
            .data[0]
        )

    def list_comparisons(self, user_id: str, limit: int = 50) -> list[dict[str, Any]]:
        return (
            self._client.table("comparisons")
            .select("*")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
            .data
        )

    def get_comparison(self, user_id: str, comparison_id: str) -> dict[str, Any] | None:
        rows = (
            self._client.table("comparisons")
            .select("*")
            .eq("id", comparison_id)
            .eq("user_id", user_id)
            .limit(1)
            .execute()
            .data
        )
        return rows[0] if rows else None

    def delete_comparison(self, user_id: str, comparison_id: str) -> bool:
        if self.get_comparison(user_id, comparison_id) is None:
            return False
        self._client.table("comparisons").delete().eq("id", comparison_id).eq(
            "user_id", user_id
        ).execute()
        return True

    # ---------------- profiles ----------------

    PROFILE_COLUMNS = [
        "id",
        "display_name",
        "username",
        "email",
        "avatar_url",
        "country",
        "language",
        "age",
        "gender",
        "bio",
    ]

    def get_profile(self, user_id: str) -> dict[str, Any] | None:
        rows = (
            self._client.table("users")
            .select(",".join(self.PROFILE_COLUMNS))
            .eq("id", user_id)
            .limit(1)
            .execute()
            .data
        )
        return rows[0] if rows else None

    def update_profile(self, user_id: str, patch: dict[str, Any]) -> dict[str, Any]:
        """Upsert profile fields for a user. Missing columns are left untouched."""
        clean = {k: v for k, v in patch.items() if k in self.PROFILE_COLUMNS and k != "id"}
        clean["id"] = user_id
        row = (
            self._client.table("users")
            .upsert(clean, on_conflict="id")
            .select(",".join(self.PROFILE_COLUMNS))
            .single()
            .execute()
            .data
        )
        return row

    # ---------------- collections ----------------

    def list_collections(self, user_id: str) -> list[dict[str, Any]]:
        rows = (
            self._client.table("collections")
            .select("id,name,created_at")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .execute()
            .data
        )
        for row in rows:
            row["style_count"] = self._collection_count(row["id"])
        return rows

    def _collection_count(self, collection_id: str) -> int:
        rows = (
            self._client.table("collection_styles")
            .select("analysis_id")
            .eq("collection_id", collection_id)
            .execute()
            .data
        )
        return len(rows)

    def create_collection(self, user_id: str, name: str) -> dict[str, Any]:
        return (
            self._client.table("collections")
            .insert({"user_id": user_id, "name": name})
            .execute()
            .data[0]
        )

    def rename_collection(self, user_id: str, collection_id: str, name: str) -> bool:
        rows = (
            self._client.table("collections")
            .update({"name": name})
            .eq("id", collection_id)
            .eq("user_id", user_id)
            .execute()
            .data
        )
        return bool(rows)

    def delete_collection(self, user_id: str, collection_id: str) -> bool:
        rows = (
            self._client.table("collections")
            .delete()
            .eq("id", collection_id)
            .eq("user_id", user_id)
            .execute()
            .data
        )
        if rows:
            (
                self._client.table("collection_styles")
                .delete()
                .eq("collection_id", collection_id)
                .execute()
            )
            return True
        return False

    def add_to_collection(self, user_id: str, collection_id: str, analysis_id: str) -> bool:
        """Add a style to a collection owned by this user. Returns False if not found."""
        own = self.get_analysis(user_id, analysis_id)
        if own is None:
            return False
        coll = (
            self._client.table("collections")
            .select("id")
            .eq("id", collection_id)
            .eq("user_id", user_id)
            .limit(1)
            .execute()
            .data
        )
        if not coll:
            return False
        (
            self._client.table("collection_styles")
            .upsert(
                {"collection_id": collection_id, "analysis_id": analysis_id},
                on_conflict="collection_id,analysis_id",
            )
            .execute()
        )
        return True

    def remove_from_collection(self, user_id: str, collection_id: str, analysis_id: str) -> bool:
        coll = (
            self._client.table("collections")
            .select("id")
            .eq("id", collection_id)
            .eq("user_id", user_id)
            .limit(1)
            .execute()
            .data
        )
        if not coll:
            return False
        (
            self._client.table("collection_styles")
            .delete()
            .eq("collection_id", collection_id)
            .eq("analysis_id", analysis_id)
            .execute()
        )
        return True

    # ---------------- subscriptions / limits ----------------

    def get_plan(self, user_id: str) -> str:
        try:
            rows = (
                self._client.table("subscriptions")
                .select("plan,status")
                .eq("user_id", user_id)
                .limit(1)
                .execute()
                .data
            )
        except Exception:
            # subscriptions table may not exist yet — everyone is free until provisioned.
            logger.warning("subscriptions lookup failed; treating user as free", exc_info=True)
            return "free"
        if rows and rows[0]["status"] == "active":
            return "pro" if rows[0]["plan"] == "pro" else "free"
        return "free"

    def is_pro(self, user_id: str) -> bool:
        return self.get_plan(user_id) == "pro"


class LocalStore:
    """Disk-backed dev store used when Supabase is not configured.

    Mirrors the SupabaseStore interface so the service and routes can treat
    both identically. Images are written under `uploads_dir` and served via
    the /uploads static mount; records persist to a small JSON file.
    """

    def __init__(self, uploads_dir: str, store_file: str) -> None:
        self.uploads_dir = Path(uploads_dir)
        self.store_file = Path(store_file)
        self.uploads_dir.mkdir(parents=True, exist_ok=True)
        self.store_file.parent.mkdir(parents=True, exist_ok=True)
        self._data: dict[str, Any] = {"analyses": [], "saved": [], "seq": 0}
        self._load()

    # ---------------- persistence helpers ----------------

    def _load(self) -> None:
        if self.store_file.exists():
            try:
                self._data = json.loads(self.store_file.read_text(encoding="utf-8"))
            except (json.JSONDecodeError, OSError):
                logger.warning("Local store file corrupt; starting fresh: %s", self.store_file)
                self._data = {"analyses": [], "saved": [], "seq": 0}
        # JSON round-trips tuples to lists; restore them so membership checks work.
        saved = self._data.get("saved") or []
        self._data["saved"] = [tuple(pair) for pair in saved]
        self._data.setdefault("analyses", [])
        self._data.setdefault("seq", 0)

    def _save(self) -> None:
        self.store_file.write_text(json.dumps(self._data, indent=2), encoding="utf-8")

    def _is_favorite(self, user_id: str, analysis_id: str) -> bool:
        return (user_id, analysis_id) in self._data["saved"]

    # ---------------- storage ----------------

    def upload_image(self, user_id: str, data: bytes, content_type: str, extension: str) -> str:
        """Write to {uploads_dir}/{user_id}/{uuid}.{ext}; returns the storage path."""
        path = f"{user_id}/{uuid.uuid4().hex}{extension}"
        dest = self.uploads_dir / path
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
        return path

    def signed_url(self, path: str) -> str | None:
        # Analyses imported without a stored image have an empty path;
        # emit None so the UI renders a placeholder instead of a broken URL.
        if not path:
            return None
        return f"/uploads/{path}"

    def read_image(self, path: str) -> bytes:
        """Read raw bytes for a stored image path."""
        dest = self.uploads_dir / path
        return dest.read_bytes()

    # ---------------- analyses ----------------

    def insert_analysis(
        self,
        *,
        user_id: str,
        image_path: str,
        style_name: str,
        style_summary: str,
        style_category: str = "Other",
        style_dna: dict[str, Any],
        generated_prompt: str,
        negative_prompt: str,
        ai_provider: str,
        confidence_score: float = 0.5,
    ) -> dict[str, Any]:
        self._data["seq"] += 1
        row: dict[str, Any] = {
            "id": f"local-{self._data['seq']}",
            "created_at": datetime.now(UTC).isoformat(),
            "user_id": user_id,
            "image_path": image_path,
            "style_name": style_name,
            "style_summary": style_summary,
            "style_category": style_category,
            "style_dna": style_dna,
            "generated_prompt": generated_prompt,
            "negative_prompt": negative_prompt,
            "ai_provider": ai_provider,
            "confidence_score": confidence_score,
        }
        self._data["analyses"].append(row)
        self._save()
        return row

    def list_analyses(self, user_id: str, limit: int = 100) -> list[dict[str, Any]]:
        rows = [r for r in self._data["analyses"] if r["user_id"] == user_id]
        rows.sort(key=lambda r: r["created_at"], reverse=True)
        for row in rows:
            row["favorite"] = self._is_favorite(user_id, row["id"])
        return rows[:limit]

    def get_analysis(self, user_id: str, analysis_id: str) -> dict[str, Any] | None:
        for row in self._data["analyses"]:
            if row["id"] == analysis_id and row["user_id"] == user_id:
                row["favorite"] = self._is_favorite(user_id, analysis_id)
                return row
        return None

    def count_analyses_today(self, user_id: str) -> int:
        start = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
        return sum(
            1
            for r in self._data["analyses"]
            if r["user_id"] == user_id and r["created_at"] >= start.isoformat()
        )

    # ---------------- style library actions ----------------

    def delete_analysis(self, user_id: str, analysis_id: str) -> bool:
        """Delete an analysis owned by this user. Returns False if not found."""
        before = len(self._data["analyses"])
        self._data["analyses"] = [
            r
            for r in self._data["analyses"]
            if not (r["id"] == analysis_id and r["user_id"] == user_id)
        ]
        if len(self._data["analyses"]) == before:
            return False
        self._data["saved"] = [pair for pair in self._data["saved"] if pair[1] != analysis_id]
        self._save()
        return True

    def rename_analysis(self, user_id: str, analysis_id: str, style_name: str) -> bool:
        """Rename an analysis owned by this user. Returns False if not found."""
        for row in self._data["analyses"]:
            if row["id"] == analysis_id and row["user_id"] == user_id:
                row["style_name"] = style_name
                self._save()
                return True
        return False

    def duplicate_analysis(self, user_id: str, analysis_id: str) -> dict[str, Any] | None:
        """Clone an analysis (same image, ' (copy)' suffix). Returns the new row or None."""
        own = self.get_analysis(user_id, analysis_id)
        if own is None:
            return None
        return self.insert_analysis(
            user_id=user_id,
            image_path=own["image_path"],
            style_name=f"{own['style_name']} (copy)",
            style_summary=own.get("style_summary", ""),
            style_category=own.get("style_category", "Other"),
            style_dna=own.get("style_dna", {}),
            generated_prompt=own.get("generated_prompt", ""),
            negative_prompt=own.get("negative_prompt", ""),
            ai_provider=own.get("ai_provider", ""),
            confidence_score=own.get("confidence_score", 0.5),
        )

    def import_analyses(self, user_id: str, items: list[dict[str, Any]]) -> int:
        """Import guest-session analyses into an account (metadata only)."""
        for item in items:
            self.insert_analysis(
                user_id=user_id,
                image_path="",
                style_name=item["style_name"],
                style_summary=item.get("style_summary", ""),
                style_category=item.get("style_category", "Other"),
                style_dna=item.get("style_dna", {}),
                generated_prompt=item.get("generated_prompt", ""),
                negative_prompt=item.get("negative_prompt", ""),
                ai_provider=item.get("ai_provider", ""),
            )
        return len(items)

    # ---------------- saved styles ----------------

    def set_favorite(self, user_id: str, analysis_id: str, favorite: bool) -> None:
        if self.get_analysis(user_id, analysis_id) is None:
            raise KeyError("analysis not found")
        if favorite:
            if (user_id, analysis_id) not in self._data["saved"]:
                self._data["saved"].append((user_id, analysis_id))
        else:
            self._data["saved"] = [
                pair for pair in self._data["saved"] if pair != (user_id, analysis_id)
            ]
        self._save()

    # ---------------- comparisons ----------------

    def insert_comparison(
        self,
        *,
        user_id: str,
        image_path_a: str,
        image_path_b: str,
        style_a: dict,
        style_b: dict,
        similarity_score: float,
        dimensions: list[dict],
        ai_summary: str,
        merged_prompt: str,
        negative_prompt: str,
        ai_provider: str,
    ) -> dict[str, Any]:
        self._data.setdefault("comparisons", [])
        self._data["seq"] += 1
        row: dict[str, Any] = {
            "id": f"compare-{self._data['seq']}",
            "created_at": datetime.now(UTC).isoformat(),
            "user_id": user_id,
            "image_path_a": image_path_a,
            "image_path_b": image_path_b,
            "style_a": style_a,
            "style_b": style_b,
            "similarity_score": similarity_score,
            "dimensions": dimensions,
            "ai_summary": ai_summary,
            "merged_prompt": merged_prompt,
            "negative_prompt": negative_prompt,
            "ai_provider": ai_provider,
        }
        self._data["comparisons"].append(row)
        self._save()
        return row

    def list_comparisons(self, user_id: str, limit: int = 50) -> list[dict[str, Any]]:
        rows = [
            r
            for r in self._data.get("comparisons", [])
            if r["user_id"] == user_id
        ]
        rows.sort(key=lambda r: r["created_at"], reverse=True)
        return rows[:limit]

    def get_comparison(self, user_id: str, comparison_id: str) -> dict[str, Any] | None:
        for row in self._data.get("comparisons", []):
            if row["id"] == comparison_id and row["user_id"] == user_id:
                return row
        return None

    def delete_comparison(self, user_id: str, comparison_id: str) -> bool:
        before = len(self._data.get("comparisons", []))
        self._data["comparisons"] = [
            r
            for r in self._data.get("comparisons", [])
            if not (r["id"] == comparison_id and r["user_id"] == user_id)
        ]
        if len(self._data["comparisons"]) != before:
            self._save()
            return True
        return False

    # ---------------- profiles ----------------

    def get_profile(self, user_id: str) -> dict[str, Any] | None:
        profile = self._data.get("profiles", {}).get(user_id)
        if profile is None:
            return None
        return dict(profile)

    def update_profile(self, user_id: str, patch: dict[str, Any]) -> dict[str, Any]:
        profiles = self._data.setdefault("profiles", {})
        current = profiles.setdefault(user_id, {"id": user_id})
        for key, value in patch.items():
            if key != "id":
                current[key] = value
        current["id"] = user_id
        profiles[user_id] = current
        self._save()
        return dict(current)

    # ---------------- collections ----------------

    def list_collections(self, user_id: str) -> list[dict[str, Any]]:
        rows = [
            c
            for c in self._data.get("collections", [])
            if c["user_id"] == user_id
        ]
        rows.sort(key=lambda c: c.get("created_at", ""), reverse=True)
        for row in rows:
            row["style_count"] = len(
                [
                    s
                    for s in self._data.get("collection_styles", [])
                    if s["collection_id"] == row["id"]
                ]
            )
        return rows

    def create_collection(self, user_id: str, name: str) -> dict[str, Any]:
        self._data["seq"] += 1
        coll = {
            "id": f"coll-{self._data['seq']}",
            "user_id": user_id,
            "name": name,
            "created_at": datetime.now(UTC).isoformat(),
        }
        self._data.setdefault("collections", []).append(coll)
        coll["style_count"] = 0
        self._save()
        return dict(coll)

    def rename_collection(self, user_id: str, collection_id: str, name: str) -> bool:
        for coll in self._data.get("collections", []):
            if coll["id"] == collection_id and coll["user_id"] == user_id:
                coll["name"] = name
                self._save()
                return True
        return False

    def delete_collection(self, user_id: str, collection_id: str) -> bool:
        before = len(self._data.get("collections", []))
        self._data["collections"] = [
            c
            for c in self._data.get("collections", [])
            if not (c["id"] == collection_id and c["user_id"] == user_id)
        ]
        if len(self._data["collections"]) == before:
            return False
        self._data["collection_styles"] = [
            s
            for s in self._data.get("collection_styles", [])
            if s["collection_id"] != collection_id
        ]
        self._save()
        return True

    def add_to_collection(self, user_id: str, collection_id: str, analysis_id: str) -> bool:
        if self.get_analysis(user_id, analysis_id) is None:
            return False
        coll = next(
            (
                c
                for c in self._data.get("collections", [])
                if c["id"] == collection_id and c["user_id"] == user_id
            ),
            None,
        )
        if coll is None:
            return False
        pairs = self._data.setdefault("collection_styles", [])
        entry = {"collection_id": collection_id, "analysis_id": analysis_id}
        if entry not in pairs:
            pairs.append(entry)
            self._save()
        return True

    def remove_from_collection(self, user_id: str, collection_id: str, analysis_id: str) -> bool:
        coll = next(
            (
                c
                for c in self._data.get("collections", [])
                if c["id"] == collection_id and c["user_id"] == user_id
            ),
            None,
        )
        if coll is None:
            return False
        before = len(self._data.get("collection_styles", []))
        self._data["collection_styles"] = [
            s
            for s in self._data.get("collection_styles", [])
            if not (s["collection_id"] == collection_id and s["analysis_id"] == analysis_id)
        ]
        if len(self._data["collection_styles"]) != before:
            self._save()
        return True

    # ---------------- subscriptions / limits ----------------

    def get_plan(self, user_id: str) -> str:
        return "free"

    def is_pro(self, user_id: str) -> bool:
        return False


Store = SupabaseStore | LocalStore


def create_store(settings: Settings) -> Store:
    """Return the real Supabase store when configured, else the local dev store."""
    if settings.is_supabase_configured:
        return SupabaseStore(settings)
    return LocalStore(
        uploads_dir=settings.local_uploads_dir,
        store_file=settings.local_store_file,
    )
