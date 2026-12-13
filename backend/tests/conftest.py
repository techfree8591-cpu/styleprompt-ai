"""Shared test fixtures.

We use an in-memory FakeStore and a FakeVisionProvider so tests never touch
network services. The API layer (validation, auth, quota, serialization) is
exercised end to end through FastAPI's TestClient.
"""

from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.models.schemas import ComparisonResult, DimensionComparison, ModelPrompts, StyleAnalysis, StyleDna
from app.providers.base import VisionProvider

TEST_JWT_SECRET = "test-secret-that-is-long-enough-for-jwt"
TEST_USER_ID = "user-123"
PRO = "user-pro"


def make_token(user_id: str = TEST_USER_ID, *, ttl_seconds: int = 3600) -> str:
    now = datetime.now(UTC)
    payload = {
        "sub": user_id,
        "aud": "authenticated",
        "role": "authenticated",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(seconds=ttl_seconds)).timestamp()),
    }
    return jwt.encode(payload, TEST_JWT_SECRET, algorithm="HS256")


@pytest.fixture
def settings() -> Settings:
    return Settings(
        openai_api_key="sk-test",
        supabase_url="https://example.supabase.co",
        supabase_service_role_key="svc-test",
        supabase_jwt_secret=TEST_JWT_SECRET,
        daily_free_limit=15,
    )


class FakeVisionProvider(VisionProvider):
    name = "openai"

    def __init__(
        self,
        analysis: StyleAnalysis | None = None,
        error: Exception | None = None,
        comparison: ComparisonResult | None = None,
    ) -> None:
        self._analysis = analysis or SAMPLE_ANALYSIS
        self._error = error
        self._compare_error: Exception | None = None
        self._comparison = comparison or SAMPLE_COMPARISON
        self.calls = 0
        self.compare_calls = 0

    async def analyze_style(self, image_bytes: bytes, mime_type: str) -> StyleAnalysis:
        self.calls += 1
        if self._error:
            raise self._error
        return self._analysis

    async def compare_styles(
        self,
        *,
        image_a: bytes | None,
        mime_a: str | None,
        image_b: bytes,
        mime_b: str,
        analysis_a: StyleAnalysis,
        analysis_b: StyleAnalysis,
    ) -> ComparisonResult:
        self.compare_calls += 1
        if self._compare_error:
            raise self._compare_error
        if self._error:
            raise self._error
        return self._comparison


SAMPLE_ANALYSIS = StyleAnalysis(
    style_name="Cyberpunk Poster",
    style_category="Graphic Design",
    style_summary="A neon-drenched poster style with heavy contrast and cinematic lighting.",
    confidence_score=0.93,
    style_dna=StyleDna(
        color_palette=["#0f172a", "#e879f9", "#22d3ee"],
        lighting="Blue rim light with pink neon accents",
        composition="Centered, dynamic magazine layout",
        camera="eye level, 35mm, shallow depth of field",
        typography="Bold sans-serif, Japanese-inspired placement",
        textures=["film grain", "halftone"],
        mood=["dark", "neon", "futuristic"],
        visual_effects=["bloom", "chromatic aberration"],
        art_movement="Neo-noir / cyberpunk",
        design_language="Neon futurist graphic design",
    ),
    generated_prompt=(
        "A subject illuminated by cyan rim light and magenta neon, cinematic, film grain..."
    ),
    negative_prompt=(
        "low quality, blurry, watermark, distorted face, extra fingers, oversaturated colors"
    ),
    model_prompts=ModelPrompts(
        midjourney="neon portrait, cyan rim light --v 6.1 --style raw",
        flux="A subject lit by cyan rim light and magenta neon...",
        ideogram="Centered poster layout, bold sans-serif headline...",
        gpt_image="Create a portrait with cyan rim light and magenta neon...",
    ),
)


SAMPLE_COMPARISON = ComparisonResult(
    similarity_score=42.0,
    dimensions=[
        DimensionComparison(
            key="color_palette",
            label="Color palette",
            value_a="#0f172a, #e879f9, #22d3ee",
            value_b="#0f172a, #e879f9, #22d3ee",
            similar=True,
            similarity=92.0,
            note="Both lean on a dark base with neon accents.",
        ),
        DimensionComparison(
            key="lighting",
            label="Lighting",
            value_a="Blue rim light with pink neon accents",
            value_b="Soft golden-hour side light",
            similar=False,
            similarity=18.0,
            note="A is artificial neon; B is natural warm light.",
        ),
        DimensionComparison(
            key="composition",
            label="Composition",
            value_a="Centered, dynamic magazine layout",
            value_b="Centered, dynamic magazine layout",
            similar=True,
            note="Identical framing and focal point.",
        ),
        DimensionComparison(
            key="camera",
            label="Camera / lens",
            value_a="eye level, 35mm, shallow depth of field",
            value_b="eye level, 35mm, shallow depth of field",
            similar=True,
            note="Same angle and lens.",
        ),
        DimensionComparison(
            key="textures",
            label="Textures",
            value_a="film grain, halftone",
            value_b="film grain",
            similar=True,
            note="Both share film grain.",
        ),
        DimensionComparison(
            key="typography",
            label="Typography",
            value_a="Bold sans-serif, Japanese-inspired placement",
            value_b="Serif editorial headline",
            similar=False,
            note="Contrasting type families.",
        ),
        DimensionComparison(
            key="visual_effects",
            label="Visual effects",
            value_a="bloom, chromatic aberration",
            value_b="vignette",
            similar=False,
            note="Different effect palettes.",
        ),
        DimensionComparison(
            key="mood",
            label="Mood",
            value_a="dark, neon, futuristic",
            value_b="warm, nostalgic",
            similar=False,
            note="Opposite emotional tones.",
        ),
        DimensionComparison(
            key="art_movement",
            label="Art movement",
            value_a="Neo-noir / cyberpunk",
            value_b="Editorial photography",
            similar=False,
            note="Different movements.",
        ),
        DimensionComparison(
            key="design_language",
            label="Design language",
            value_a="Neon futurist graphic design",
            value_b="Minimal editorial grid",
            similar=False,
            note="Different visual systems.",
        ),
    ],
    ai_summary=(
        "The two styles share a dark foundation and centered composition, but "
        "diverge sharply on lighting, mood, and typography: neon futurism vs "
        "warm editorial minimalism."
    ),
    merged_prompt=(
        "A subject lit by soft warm side light, framed centrally with a bold "
        "sans-serif headline, dark cinematic base with subtle neon accents and "
        "light film grain."
    ),
    negative_prompt="low quality, blurry, watermark, distorted face",
)


class FakeStore:
    """In-memory stand-in for SupabaseStore."""

    def __init__(self) -> None:
        self.analyses: dict[str, dict[str, Any]] = {}
        self.saved: set[tuple[str, str]] = set()
        self.pro_users: set[str] = set()
        self.profiles: dict[str, dict[str, Any]] = {}
        self.collections: dict[str, dict[str, Any]] = {}
        self.collection_styles: set[tuple[str, str]] = set()
        self.comparisons: dict[str, dict[str, Any]] = {}
        self._today_count = 0
        self._seq = 0

    def upload_image(self, user_id: str, data: bytes, content_type: str, extension: str) -> str:
        return f"{user_id}/img{extension}"

    def signed_url(self, path: str) -> str:
        return f"https://signed.example/{path}"

    def read_image(self, path: str) -> bytes:
        return b"fake-image-bytes"

    def insert_analysis(self, **kwargs: Any) -> dict[str, Any]:
        self._seq += 1
        row = {
            "id": f"analysis-{self._seq}",
            "image_path": kwargs["image_path"],
            "created_at": datetime.now(UTC).isoformat(),
            **kwargs,
        }
        row.setdefault("confidence_score", 0.5)
        self.analyses[row["id"]] = row
        return row

    def list_analyses(self, user_id: str, limit: int = 100) -> list[dict[str, Any]]:
        rows = [r for r in self.analyses.values() if r["user_id"] == user_id]
        rows.sort(key=lambda r: r["created_at"], reverse=True)
        for row in rows:
            row["favorite"] = (user_id, row["id"]) in self.saved
        return rows[:limit]

    def get_analysis(self, user_id: str, analysis_id: str) -> dict[str, Any] | None:
        row = self.analyses.get(analysis_id)
        if row is None or row["user_id"] != user_id:
            return None
        row["favorite"] = (user_id, analysis_id) in self.saved
        return row

    def count_analyses_today(self, user_id: str) -> int:
        return self._today_count

    def delete_analysis(self, user_id: str, analysis_id: str) -> bool:
        row = self.analyses.pop(analysis_id, None)
        if row is None or row["user_id"] != user_id:
            if row is not None:
                self.analyses[analysis_id] = row
            return False
        self.saved = {pair for pair in self.saved if pair[1] != analysis_id}
        return True

    def rename_analysis(self, user_id: str, analysis_id: str, style_name: str) -> bool:
        row = self.analyses.get(analysis_id)
        if row is None or row["user_id"] != user_id:
            return False
        row["style_name"] = style_name
        return True

    def duplicate_analysis(self, user_id: str, analysis_id: str) -> dict[str, Any] | None:
        row = self.analyses.get(analysis_id)
        if row is None or row["user_id"] != user_id:
            return None
        return self.insert_analysis(
            user_id=user_id,
            image_path=row["image_path"],
            style_name=f"{row['style_name']} (copy)",
            style_summary=row.get("style_summary", ""),
            style_dna=row.get("style_dna", {}),
            generated_prompt=row.get("generated_prompt", ""),
            negative_prompt=row.get("negative_prompt", ""),
            ai_provider=row.get("ai_provider", ""),
        )

    def import_analyses(self, user_id: str, items: list[dict[str, Any]]) -> int:
        for item in items:
            self.insert_analysis(
                user_id=user_id,
                image_path="",
                style_name=item["style_name"],
                style_summary=item.get("style_summary", ""),
                style_dna=item.get("style_dna", {}),
                generated_prompt=item.get("generated_prompt", ""),
                negative_prompt=item.get("negative_prompt", ""),
                ai_provider=item.get("ai_provider", ""),
            )
        return len(items)

    def set_favorite(self, user_id: str, analysis_id: str, favorite: bool) -> None:
        if analysis_id not in self.analyses or self.analyses[analysis_id]["user_id"] != user_id:
            raise KeyError("analysis not found")
        if favorite:
            self.saved.add((user_id, analysis_id))
        else:
            self.saved.discard((user_id, analysis_id))

    # ---------------- comparisons ----------------

    def insert_comparison(self, **kwargs: Any) -> dict[str, Any]:
        self._seq += 1
        row = {
            "id": f"compare-{self._seq}",
            "created_at": datetime.now(UTC).isoformat(),
            **kwargs,
        }
        self.comparisons[row["id"]] = row
        return row

    def list_comparisons(self, user_id: str, limit: int = 50) -> list[dict[str, Any]]:
        rows = [r for r in self.comparisons.values() if r["user_id"] == user_id]
        rows.sort(key=lambda r: r["created_at"], reverse=True)
        return rows[:limit]

    def get_comparison(self, user_id: str, comparison_id: str) -> dict[str, Any] | None:
        row = self.comparisons.get(comparison_id)
        if row is None or row["user_id"] != user_id:
            return None
        return row

    def delete_comparison(self, user_id: str, comparison_id: str) -> bool:
        row = self.comparisons.pop(comparison_id, None)
        if row is None or row["user_id"] != user_id:
            if row is not None:
                self.comparisons[comparison_id] = row
            return False
        return True

    # ---------------- profiles ----------------

    def get_profile(self, user_id: str) -> dict[str, Any] | None:
        return dict(self.profiles.get(user_id)) if user_id in self.profiles else None

    def update_profile(self, user_id: str, patch: dict[str, Any]) -> dict[str, Any]:
        current = self.profiles.setdefault(user_id, {"id": user_id})
        for k, v in patch.items():
            if k != "id":
                current[k] = v
        current["id"] = user_id
        self.profiles[user_id] = current
        return dict(current)

    # ---------------- collections ----------------

    def list_collections(self, user_id: str) -> list[dict[str, Any]]:
        return [
            {**c, "style_count": sum(1 for s in self.collection_styles if s[1] == c["id"])}
            for c in self.collections.values()
            if c["user_id"] == user_id
        ]

    def create_collection(self, user_id: str, name: str) -> dict[str, Any]:
        cid = f"coll-{len(self.collections) + 1}"
        coll = {"id": cid, "user_id": user_id, "name": name, "style_count": 0}
        self.collections[cid] = coll
        return dict(coll)

    def rename_collection(self, user_id: str, collection_id: str, name: str) -> bool:
        coll = self.collections.get(collection_id)
        if coll is None or coll["user_id"] != user_id:
            return False
        coll["name"] = name
        return True

    def delete_collection(self, user_id: str, collection_id: str) -> bool:
        coll = self.collections.pop(collection_id, None)
        if coll is None or coll["user_id"] != user_id:
            if coll is not None:
                self.collections[collection_id] = coll
            return False
        self.collection_styles = {p for p in self.collection_styles if p[1] != collection_id}
        return True

    def add_to_collection(self, user_id: str, collection_id: str, analysis_id: str) -> bool:
        if analysis_id not in self.analyses or self.analyses[analysis_id]["user_id"] != user_id:
            return False
        coll = self.collections.get(collection_id)
        if coll is None or coll["user_id"] != user_id:
            return False
        self.collection_styles.add((analysis_id, collection_id))
        return True

    def remove_from_collection(self, user_id: str, collection_id: str, analysis_id: str) -> bool:
        coll = self.collections.get(collection_id)
        if coll is None or coll["user_id"] != user_id:
            return False
        self.collection_styles.discard((analysis_id, collection_id))
        return True

    def get_plan(self, user_id: str) -> str:
        return "pro" if user_id in self.pro_users else "free"

    def is_pro(self, user_id: str) -> bool:
        return self.get_plan(user_id) == "pro"


@pytest.fixture
def fake_store() -> FakeStore:
    return FakeStore()


@pytest.fixture
def fake_provider() -> FakeVisionProvider:
    return FakeVisionProvider()


@pytest.fixture
def client(
    settings: Settings, fake_store: FakeStore, fake_provider: FakeVisionProvider
) -> TestClient:
    from app.api import deps
    from app.main import app

    app.dependency_overrides[deps.get_settings] = lambda: settings
    app.dependency_overrides[deps.get_provider] = lambda: fake_provider
    app.dependency_overrides[deps.get_store] = lambda: fake_store
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def png_bytes() -> bytes:
    """Minimal valid 1x1 PNG (also passes our magic-byte sniff)."""
    return (
        b"\x89PNG\r\n\x1a\n"
        b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
        b"\x00\x00\x00\x0aIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01\r\n\x2d\xb4"
        b"\x00\x00\x00\x00IEND\xaeB`\x82"
    )



