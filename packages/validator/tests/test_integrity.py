"""The 18 v1 integrity tests, ported to schema 2.0 and kept behaviourally identical."""

from __future__ import annotations

import copy
import hashlib
from typing import Any

import pytest

from scv_validator import strict_json_loads, validate_bundle
from tests.support import QUOTE, STAMP, citation, codes, valid_bundle


def test_accepts_linked_snapshot_bundle() -> None:
    report = validate_bundle(valid_bundle())
    assert report["ok"], report["findings"]
    assert report["checked_claims"] == 1
    assert report["checked_snapshots"] == 1
    assert len(report["bundle_sha256"]) == 64


def test_rejects_modified_snapshot_content_hash() -> None:
    bundle = valid_bundle()
    bundle["snapshots"][0]["content"] += " changed"
    assert "snapshot_hash_mismatch" in codes(bundle)


def test_rejects_whole_page_sized_snapshot_archive() -> None:
    bundle = valid_bundle()
    bundle["snapshots"][0]["content"] = "x" * 20_001
    bundle["snapshots"][0]["sha256"] = hashlib.sha256(
        bundle["snapshots"][0]["content"].encode()
    ).hexdigest()
    assert "snapshot_too_large" in codes(bundle)


def test_rejects_quote_that_is_not_exact_snapshot_substring() -> None:
    bundle = valid_bundle()
    bundle["claims"][0]["citations"][0]["quote"] = "acme carbon frame, DEMO t-700"
    assert "quote_mismatch" in codes(bundle)


def test_rejects_snapshot_url_drift_even_if_hostname_matches() -> None:
    bundle = valid_bundle()
    bundle["snapshots"][0]["original_url"] = "https://example.test/bike?variant=electronic"
    assert "snapshot_url_mismatch" in codes(bundle)


def test_rejects_snapshot_from_different_source() -> None:
    bundle = valid_bundle()
    bundle["sources"].append(
        {
            "id": "other",
            "title": "Other",
            "publisher": "Other",
            "url": "https://other.test/",
            "kind": "retailer",
            "retrieved_at": STAMP,
        }
    )
    bundle["claims"][0]["citations"][0]["source_id"] = "other"
    assert "citation_linkage" in codes(bundle)


def test_rejects_invalid_and_path_like_ids() -> None:
    bundle = valid_bundle()
    bundle["id"] = "../published"
    assert "invalid_id" in codes(bundle)


def test_rejects_premise_cycle() -> None:
    bundle = valid_bundle()
    first = bundle["claims"][0]
    first["status"] = "inferred"
    first["premise_claim_ids"] = [first["id"]]
    assert "premise_cycle" in codes(bundle)


def test_rejects_unreciprocated_conflict() -> None:
    bundle = valid_bundle()
    bundle["nodes"].append(
        {
            "id": "fork",
            "label": "Fork",
            "kind": "component",
            "category": "frameset",
            "chain_tier": 1,
            "claim_ids": ["fork-material"],
        }
    )
    new_claim = copy.deepcopy(bundle["claims"][0])
    new_claim.update(id="fork-material", subject_id="fork", conflicts_with=[])
    bundle["claims"][0]["conflicts_with"] = ["fork-material"]
    bundle["claims"].append(new_claim)
    assert "conflict_not_reciprocal" in codes(bundle)


def test_rejects_relationship_edge_without_supporting_claim() -> None:
    bundle = valid_bundle()
    bundle["edges"][0]["claim_ids"] = []
    assert "edge_claims" in codes(bundle)


def test_rejects_edge_linked_only_to_claim_about_unrelated_node() -> None:
    bundle = valid_bundle()
    bundle["nodes"].append(
        {
            "id": "wheelset",
            "label": "Wheelset",
            "kind": "component",
            "category": "wheels",
            "chain_tier": 1,
            "claim_ids": [],
        }
    )
    bundle["edges"][0].update(source="bike", target="wheelset")
    # frame-material is internally valid but does not concern either endpoint.
    assert "edge_claim_subject" in codes(bundle)


def test_blocks_company_context_from_proving_owner_unit_factory() -> None:
    bundle = valid_bundle()
    bundle["claims"][0].update(
        predicate="manufacturing_origin",
        value="Cambodia",
        statement="This owner's bike was assembled in Cambodia.",
        status="manufacturer_claim",
        scope="owner_unit",
    )
    bundle["sources"][0]["kind"] = "manufacturer"
    assert "owner_origin_scope" in codes(bundle)


def test_anecdote_cannot_be_relabelled_independent_documentation() -> None:
    bundle = valid_bundle()
    bundle["sources"][0]["kind"] = "owner_anecdote"
    assert "evidence_laundering" in codes(bundle)


def test_unknown_claim_must_say_what_is_unknown() -> None:
    bundle = valid_bundle()
    bundle["claims"][0].update(
        status="unknown", statement="The factory was Cambodia.", citations=[]
    )
    assert "unknown_certainty" in codes(bundle)


def test_owner_report_requires_owner_statement_source() -> None:
    bundle = valid_bundle()
    bundle["claims"][0]["status"] = "owner_reported"
    assert "owner_status_source" in codes(bundle)


def test_rejects_duplicate_json_keys_and_nonstandard_numbers() -> None:
    with pytest.raises(ValueError, match="Duplicate JSON object key"):
        strict_json_loads('{"id":"one","id":"two"}')
    with pytest.raises(ValueError, match="Invalid JSON numeric constant"):
        strict_json_loads('{"weight":NaN}')


def test_malformed_nested_types_return_findings_instead_of_crashing() -> None:
    bundle = valid_bundle()
    bundle["nodes"][0]["id"] = []
    bundle["claims"][0]["status"] = []
    bundle["sources"][0]["kind"] = {}
    report = validate_bundle(bundle)
    assert not report["ok"]
    assert report["findings"]


def test_source_status_laundering_requires_independent_document() -> None:
    bundle = valid_bundle()
    bundle["sources"][0]["kind"] = "manufacturer"
    assert "evidence_laundering" in codes(bundle)
    bundle["sources"].append(
        {
            "id": "gov",
            "title": "Public record",
            "publisher": "Government",
            "url": "https://gov.test/record",
            "kind": "government",
            "retrieved_at": STAMP,
        }
    )
    excerpt: dict[str, Any] = {
        "id": "gov-excerpt",
        "source_id": "gov",
        "original_url": "https://gov.test/record",
        "capture_method": "web_extraction",
        "retrieved_at": STAMP,
        "content": QUOTE,
        "sha256": hashlib.sha256(QUOTE.encode()).hexdigest(),
    }
    bundle["snapshots"].append(excerpt)
    bundle["claims"][0]["citations"].append(
        {**citation("gov-excerpt", "gov"), "locator": "Record body"}
    )
    assert "evidence_laundering" not in codes(bundle)
