"""Unit tests for the shared provider JSON-extraction helper."""

import json

import pytest

from app.providers.base import parse_json_object

OBJECT = {"style_name": "Neo Noir", "score": 42}


def test_plain_json() -> None:
    assert parse_json_object(json.dumps(OBJECT)) == OBJECT


def test_markdown_fence() -> None:
    assert parse_json_object(f"```json\n{json.dumps(OBJECT)}\n```") == OBJECT


def test_leading_and_trailing_text() -> None:
    raw = f"Sure! Here is the result: {json.dumps(OBJECT)} Hope that helps!"
    assert parse_json_object(raw) == OBJECT


def test_trailing_garbage_after_complete_object() -> None:
    # Simulates a response cut off after a complete object plus stray text.
    assert parse_json_object(f'{json.dumps(OBJECT)}"extra truncated') == OBJECT


def test_mid_string_truncation_still_raises() -> None:
    # A response truncated mid-string has no closing brace; recovery is not
    # possible, so we must fail loudly (the token-cap bump prevents this in
    # practice). Documenting the limitation explicitly.
    truncated = '{"style_name": "Neo Noir", "style_summary": "cut off here'
    with pytest.raises(json.JSONDecodeError):
        parse_json_object(truncated)


def test_no_braces_raises() -> None:
    with pytest.raises(json.JSONDecodeError):
        parse_json_object("no json here")


def test_whitespace_only_raises() -> None:
    with pytest.raises(json.JSONDecodeError):
        parse_json_object("   \n  ")
