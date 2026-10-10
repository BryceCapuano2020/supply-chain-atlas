"""The one-sentence rule (CONTRACT.md, N2) is one specification with three implementations.

tests/vectors/summary.json holds the cases. This file runs them through the gate (rules_v4), through
the merge script, and through a summary in a whole bundle. The TypeScript test reads the same file.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from scv_validator import validate_bundle
from scv_validator.sentence import is_one_sentence
from tests.support import load_script, valid_bundle

VECTORS: list[dict[str, Any]] = json.loads(
    (Path(__file__).resolve().parent / "vectors" / "summary.json").read_text(encoding="utf-8")
)
merge = load_script("merge_findings")
IDS = [vector["id"] for vector in VECTORS]


@pytest.mark.parametrize("vector", VECTORS, ids=IDS)
def test_the_gate_reads_the_vector(vector: dict[str, Any]) -> None:
    assert is_one_sentence(vector["input"]) is vector["ok"], vector["reason"]


@pytest.mark.parametrize("vector", VECTORS, ids=IDS)
def test_the_merge_reads_the_vector(vector: dict[str, Any]) -> None:
    assert merge.is_one_sentence(vector["input"]) is vector["ok"], vector["reason"]


@pytest.mark.parametrize("vector", VECTORS, ids=IDS)
def test_a_bundle_summary_follows_the_vector_when_its_length_allows(vector: dict[str, Any]) -> None:
    """Inside the 20 to 160 character range, the summary finding is exactly the vector's verdict."""
    text = vector["input"]
    if not 20 <= len(text) <= 160:
        pytest.skip("outside the summary length range, which the length rule decides")
    bundle = valid_bundle()
    bundle.update(
        schema_version="2.1",
        number=1,
        category="Road bicycle",
        summary=text,
        revised_at="2026-10-10T03:00:00Z",
    )
    bundle["nodes"][1]["lead_claim_ids"] = ["frame-material"]
    codes = {finding["code"] for finding in validate_bundle(bundle)["findings"]}
    if vector["ok"]:
        assert "summary_sentence" not in codes
    else:
        assert "summary_sentence" in codes or "display_control" in codes


def test_the_vectors_cover_the_review_bypasses_and_the_false_positive() -> None:
    ids = set(IDS)
    assert {"review-bypass-no-space-before-uppercase", "review-bypass-ellipsis-joined"} <= ids
    assert "review-false-positive-vs" in ids
    assert len(VECTORS) >= 30
