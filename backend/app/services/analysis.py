"""Analysis orchestrator: validate → compress handled client-side → AI → persist."""

import logging

from app.core.config import Settings
from app.models.schemas import (
    AnalyzeResponse,
    CompareResponse,
    DimensionComparison,
    LimitsResponse,
    ModelPrompts,
    StyleAnalysis,
)
from app.providers.base import VisionProvider
from app.services.store import Store

logger = logging.getLogger(__name__)

# Canonical DNA comparison rows, in display order. The provider is asked for
# exactly these; missing keys are filled server-side so the API contract stays
# stable regardless of model output.
COMPARISON_DIMENSIONS: list[tuple[str, str]] = [
    ("color_palette", "Color palette"),
    ("lighting", "Lighting"),
    ("composition", "Composition"),
    ("camera", "Camera / lens"),
    ("textures", "Textures"),
    ("typography", "Typography"),
    ("visual_effects", "Visual effects"),
    ("mood", "Mood"),
    ("art_movement", "Art movement"),
    ("design_language", "Design language"),
]


class RateLimitError(RuntimeError):
    """Raised when a free user has used their daily quota."""


class SavedStyleNotFoundError(RuntimeError):
    """Raised when a user references a saved analysis that is not theirs."""


class AnalysisService:
    def __init__(self, provider: VisionProvider, store: Store, settings: Settings) -> None:
        self.provider = provider
        self.store = store
        self.settings = settings

    async def analyze(
        self, *, user_id: str, image_bytes: bytes, mime_type: str, extension: str
    ) -> AnalyzeResponse:
        analysis = _fill_model_prompts(await self.provider.analyze_style(image_bytes, mime_type))

        image_path = self.store.upload_image(user_id, image_bytes, mime_type, extension)
        image_url = self.store.signed_url(image_path)

        # No DB migration: model_prompts rides inside the style_dna JSONB and
        # is split back out to the top level when a row is read (history.py).
        dna = analysis.style_dna.model_dump()
        if analysis.model_prompts:
            dna["model_prompts"] = analysis.model_prompts.model_dump()

        row = self.store.insert_analysis(
            user_id=user_id,
            image_path=image_path,
            style_name=analysis.style_name,
            style_summary=analysis.style_summary,
            style_category=analysis.style_category,
            style_dna=dna,
            generated_prompt=analysis.generated_prompt,
            negative_prompt=analysis.negative_prompt,
            ai_provider=self.provider.name,
            confidence_score=analysis.confidence_score,
        )

        return AnalyzeResponse(
            **analysis.model_dump(),
            id=row["id"],
            image_url=image_url,
            ai_provider=self.provider.name,
            created_at=row.get("created_at"),
        )

    async def compare(
        self,
        *,
        user_id: str,
        image_a: bytes,
        mime_a: str,
        ext_a: str,
        image_b: bytes,
        mime_b: str,
        ext_b: str,
    ) -> CompareResponse:
        """Analyze both images with the normal pipeline, then produce a comparison.

        Each image goes through the exact same analyze_style + persist path as a
        single analysis (so both appear in history/library), then the provider
        compares the two and we persist the comparison row.
        """
        result_a = await self.analyze(
            user_id=user_id,
            image_bytes=image_a,
            mime_type=mime_a,
            extension=ext_a,
        )
        result_b = await self.analyze(
            user_id=user_id,
            image_bytes=image_b,
            mime_type=mime_b,
            extension=ext_b,
        )

        try:
            comparison = await self.provider.compare_styles(
            image_a=image_a,
            mime_a=mime_a,
            image_b=image_b,
            mime_b=mime_b,
            analysis_a=result_a,
            analysis_b=result_b,
        )

        except Exception:
            # The two analyses were already persisted; roll them back so a
            # failed comparison doesn't consume quota with orphaned rows.
            # (The uploaded image objects stay in storage — the Store interface
            # has no delete_image, and they're tiny private objects.)
            for analysis_id in (result_a.id, result_b.id):
                if analysis_id:
                    try:
                        self.store.delete_analysis(user_id, analysis_id)
                    except Exception:  # best-effort cleanup
                        logger.warning("Failed to roll back analysis %s", analysis_id)
            raise

        # Normalize against the canonical key list so the response always has
        # every dimension row, even if the model omitted one.
        dimensions = self._normalize_dimensions(
            comparison.dimensions, result_a, result_b
        )

        row_a = self.store.get_analysis(user_id, result_a.id or "")
        row_b = self.store.get_analysis(user_id, result_b.id or "")

        row = self.store.insert_comparison(
            user_id=user_id,
            image_path_a=(row_a or {}).get("image_path", ""),
            image_path_b=(row_b or {}).get("image_path", ""),
            # mode="json" keeps created_at as an ISO string (JSON-safe) so the
            # LocalStore can persist the row; extra AnalyzeResponse metadata
            # (id, image_url, ...) is harmless and ignored on revalidation.
            style_a=result_a.model_dump(mode="json"),
            style_b=result_b.model_dump(mode="json"),
            similarity_score=comparison.similarity_score,
            dimensions=[d.model_dump() for d in dimensions],
            ai_summary=comparison.ai_summary,
            merged_prompt=comparison.merged_prompt,
            negative_prompt=comparison.negative_prompt,
            ai_provider=self.provider.name,
        )

        return CompareResponse(
            style_a=result_a,
            style_b=result_b,
            similarity_score=comparison.similarity_score,
            dimensions=dimensions,
            ai_summary=comparison.ai_summary,
            merged_prompt=comparison.merged_prompt,
            negative_prompt=comparison.negative_prompt,
            id=row["id"],
            image_url_a=result_a.image_url,
            image_url_b=result_b.image_url,
            ai_provider=self.provider.name,
            created_at=row.get("created_at"),
        )

    async def compare_with_saved(
        self,
        *,
        user_id: str,
        image_bytes: bytes,
        mime_type: str,
        extension: str,
        saved_analysis_id: str,
    ) -> CompareResponse:
        """Compare a newly uploaded image against an already-saved analysis.

        The saved style is NOT re-analyzed: its stored analysis data is reused
        directly, and only the new upload runs through the analyze pipeline
        (costing one quota slot). The saved image is loaded from storage when
        available so the provider can still see both visuals.
        """
        saved_row = self.store.get_analysis(user_id, saved_analysis_id)
        if saved_row is None:
            raise SavedStyleNotFoundError("Saved style not found.")

        saved_analysis = StyleAnalysis.model_validate(
            {**saved_row, "model_prompts": (saved_row.get("style_dna") or {}).get("model_prompts")}
        )

        # Analyze ONLY the new image via the normal pipeline (persisted, quota).
        result_b = await self.analyze(
            user_id=user_id,
            image_bytes=image_bytes,
            mime_type=mime_type,
            extension=extension,
        )

        # Load the saved image bytes so the comparison model can see both.
        image_a: bytes | None = None
        mime_a: str | None = None
        saved_path = saved_row.get("image_path", "") or ""
        if saved_path:
            try:
                image_a = self.store.read_image(saved_path)
                mime_a = _mime_for_path(saved_path)
            except Exception:
                logger.warning(
                    "Could not load saved image %s for user %s; comparing from analysis data.",
                    saved_path,
                    user_id,
                )

        try:
            comparison = await self.provider.compare_styles(
                image_a=image_a,
                mime_a=mime_a,
                image_b=image_bytes,
                mime_b=mime_type,
                analysis_a=saved_analysis,
                analysis_b=result_b,
            )
        except Exception:
            # The new analysis was persisted; roll it back so a failed
            # comparison doesn't consume quota with an orphaned row.
            if result_b.id:
                try:
                    self.store.delete_analysis(user_id, result_b.id)
                except Exception:  # best-effort cleanup
                    logger.warning("Failed to roll back analysis %s", result_b.id)
            raise

        dimensions = self._normalize_dimensions(
            comparison.dimensions, saved_analysis, result_b
        )

        row_b = self.store.get_analysis(user_id, result_b.id or "")
        row = self.store.insert_comparison(
            user_id=user_id,
            image_path_a=saved_path,
            image_path_b=(row_b or {}).get("image_path", ""),
            style_a=saved_analysis.model_dump(mode="json"),
            style_b=result_b.model_dump(mode="json"),
            similarity_score=comparison.similarity_score,
            dimensions=[d.model_dump() for d in dimensions],
            ai_summary=comparison.ai_summary,
            merged_prompt=comparison.merged_prompt,
            negative_prompt=comparison.negative_prompt,
            ai_provider=self.provider.name,
        )

        return CompareResponse(
            style_a=saved_analysis,
            style_b=result_b,
            similarity_score=comparison.similarity_score,
            dimensions=dimensions,
            ai_summary=comparison.ai_summary,
            merged_prompt=comparison.merged_prompt,
            negative_prompt=comparison.negative_prompt,
            id=row["id"],
            image_url_a=self.store.signed_url(saved_path) if saved_path else None,
            image_url_b=result_b.image_url,
            ai_provider=self.provider.name,
            created_at=row.get("created_at"),
        )

    @staticmethod
    def _normalize_dimensions(
        raw: list[DimensionComparison],
        a: StyleAnalysis,
        b: StyleAnalysis,
    ) -> list[DimensionComparison]:
        """Guarantee one row per canonical key, in display order."""
        by_key = {d.key: d for d in raw}
        dna_a = a.style_dna.model_dump()
        dna_b = b.style_dna.model_dump()
        out: list[DimensionComparison] = []
        for key, label in COMPARISON_DIMENSIONS:
            row = by_key.get(key)
            similar = bool(row.similar if row else False)
            out.append(
                DimensionComparison(
                    key=key,
                    label=label,
                    value_a=(row.value_a if row else "") or _render_dna(dna_a, key),
                    value_b=(row.value_b if row else "") or _render_dna(dna_b, key),
                    similar=similar,
                    note=row.note if row else "",
                    # Derive a per-dimension score from the verdict when the
                    # model didn't return one, keeping the contract stable.
                    similarity=_dimension_similarity(row, similar),
                )
            )
        return out

    def limits(self, user_id: str) -> LimitsResponse:
        plan = self.store.get_plan(user_id)
        if plan == "pro":
            return LimitsResponse(plan="pro", daily_limit=0, used_today=0, unlimited=True)
        used = self.store.count_analyses_today(user_id)
        return LimitsResponse(
            plan="free",
            daily_limit=self.settings.daily_free_limit,
            used_today=used,
            unlimited=False,
        )

    def enforce_daily_limit(self, user_id: str, cost: int = 1) -> None:
        """Raise RateLimitError if a free user can't afford `cost` more analyses.

        A comparison runs the analyze pipeline twice, so it should reserve two
        slots up front (cost=2) instead of letting the first analyze pass and
        the second exceed the quota.
        """
        limits = self.limits(user_id)
        if limits.unlimited:
            return
        if limits.used_today + cost > limits.daily_limit:
            raise RateLimitError(
                f"Daily free limit reached ({limits.daily_limit} analyses). "
                "Upgrade to Pro for unlimited."
            )


def _fill_model_prompts(analysis: StyleAnalysis) -> StyleAnalysis:
    """Fill any model_prompts the provider omitted from generated_prompt."""
    mp = analysis.model_prompts or ModelPrompts()
    base = analysis.generated_prompt
    filled = ModelPrompts(
        midjourney=mp.midjourney or (f"{base} --v 6.1 --style raw" if base else ""),
        flux=mp.flux or base,
        ideogram=mp.ideogram or base,
        gpt_image=mp.gpt_image or base,
    )
    return analysis.model_copy(update={"model_prompts": filled})


def _render_dna(dna: dict, key: str) -> str:
    """Render a DNA value the same way the UI shows it (arrays joined)."""
    value = dna.get(key)
    if isinstance(value, list):
        return ", ".join(str(v) for v in value if v)
    if isinstance(value, str):
        return value
    return ""


def _dimension_similarity(row: DimensionComparison | None, similar: bool) -> float:
    """Per-dimension 0-100 score, clamped; defaults tied to the verdict."""
    if row is not None and row.similarity is not None:
        return max(0.0, min(100.0, float(row.similarity)))
    return 85.0 if similar else 30.0


def _mime_for_path(path: str) -> str:
    """Best-effort mime from a storage path extension."""
    lower = path.lower()
    if lower.endswith(".png"):
        return "image/png"
    if lower.endswith(".webp"):
        return "image/webp"
    if lower.endswith(".jpg") or lower.endswith(".jpeg"):
        return "image/jpeg"
    return "application/octet-stream"
