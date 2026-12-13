"""Tests for the pydantic API contract."""

from pydantic import ValidationError
import pytest

from app.models.schemas import AnalyzeResponse, StyleAnalysis, StyleDna


def test_style_dna_defaults() -> None:
    dna = StyleDna()
    assert dna.color_palette == []
    assert dna.mood == []
    assert dna.lighting == ""
    assert dna.camera == ""


def test_style_analysis_requires_core_fields() -> None:
    with pytest.raises(ValidationError):
        StyleAnalysis()  # type: ignore[call-arg]


def test_confidence_score_clamped() -> None:
    with pytest.raises(ValidationError):
        StyleAnalysis(style_name="x", style_summary="y", confidence_score=1.5)


def test_analyze_response_roundtrip() -> None:
    analysis = StyleAnalysis(
        style_name="Neon Noir",
        style_summary="Dark cinematic look.",
        style_dna=StyleDna(color_palette=["#000000"], mood=["dark"]),
        generated_prompt="A subject...",
        negative_prompt="blurry",
    )
    resp = AnalyzeResponse(**analysis.model_dump(), id="abc", ai_provider="gemini")
    assert resp.id == "abc"
    assert resp.style_dna.color_palette == ["#000000"]
    assert resp.model_dump()["ai_provider"] == "gemini"


def test_supabase_store_degrades_when_tables_missing() -> None:
    """Partially-provisioned projects (no subscriptions/saved_styles) must not 500."""
    from app.services.store import SupabaseStore

    store = SupabaseStore.__new__(SupabaseStore)

    class _Boom:
        def table(self, *args, **kwargs):
            raise RuntimeError("missing table")

    store._client = _Boom()
    assert store.get_plan("u1") == "free"
    assert store._favorite_ids("u1") == set()
