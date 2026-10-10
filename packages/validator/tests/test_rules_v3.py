"""Passing and failing cases for schema 2.0 rules R14 to R16 and R19."""

from __future__ import annotations

import copy
from typing import Any

import pytest

from scv_validator import validate_bundle
from tests.support import (
    QUOTE,
    STAMP,
    attach,
    citation,
    claim,
    codes,
    node,
    place,
    probable_claim,
    process,
    route,
    sha,
    valid_bundle,
    with_two_places,
)


def assert_ok(bundle: dict[str, Any]) -> None:
    report = validate_bundle(bundle)
    assert report["ok"], report["findings"]


def add_source(bundle: dict[str, Any], source_id: str, kind: str) -> None:
    """A source and one snapshot that contains the shared fixture quote."""
    url = f"https://{source_id}.test/page"
    bundle["sources"].append(
        {
            "id": source_id,
            "title": f"{source_id} page",
            "publisher": "Fixture Publisher",
            "url": url,
            "kind": kind,
            "retrieved_at": STAMP,
        }
    )
    bundle["snapshots"].append(
        {
            "id": f"{source_id}-excerpt",
            "source_id": source_id,
            "original_url": url,
            "capture_method": "web_extraction",
            "retrieved_at": STAMP,
            "content": QUOTE,
            "sha256": sha(QUOTE),
        }
    )


def probable_base() -> dict[str, Any]:
    bundle = valid_bundle()
    attach(bundle, probable_claim("frame-typical", "frame"))
    return bundle


# R14: a claim whose citations resolve only to industry or statistics sources is probable.


@pytest.mark.parametrize(
    "kind", ["industry_reporting", "industry_data", "trade_statistics", "government_data"]
)
def test_r14_fails_for_cited_claim_resting_only_on_industry_kind(kind: str) -> None:
    bundle = valid_bundle()
    add_source(bundle, "trade", kind)
    bundle["claims"][0]["citations"] = [citation("trade-excerpt", "trade")]
    assert "cited_claim_industry_only" in codes(bundle)


def test_r14_passes_for_probable_claim_resting_on_industry_source() -> None:
    bundle = probable_base()
    add_source(bundle, "trade", "trade_statistics")
    bundle["claims"][1]["citations"] = [citation("trade-excerpt", "trade")]
    assert "cited_claim_industry_only" not in codes(bundle)


def test_r14_passes_when_a_cited_claim_has_a_firm_source_too() -> None:
    bundle = valid_bundle()
    add_source(bundle, "trade", "trade_statistics")
    bundle["claims"][0]["citations"].append(citation("trade-excerpt", "trade"))
    assert "cited_claim_industry_only" not in codes(bundle)


def test_r14_passes_for_cited_claim_on_manufacturer_source() -> None:
    assert "cited_claim_industry_only" not in codes(valid_bundle())


# R15a: a node lists only claims whose subject is that node.


def test_r15a_passes_when_every_listed_claim_is_about_the_node() -> None:
    assert_ok(valid_bundle())


def test_r15a_fails_when_a_node_lists_a_claim_about_another_node() -> None:
    bundle = valid_bundle()
    bundle["nodes"].append(node("maker", "actor", None, ["frame-material"]))
    assert "node_claim_subject" in codes(bundle)


def test_r15a_fails_when_a_facility_lists_a_probable_claim_about_its_part() -> None:
    bundle = probable_base()
    bundle["nodes"].append(node("plant", "facility", 2, ["frame-typical"]))
    assert "node_claim_subject" in codes(bundle)


# R15b: probable claims may not reach a firm through a process, route or place.


def _with_firm(kind: str, chain_tier: object) -> dict[str, Any]:
    bundle = with_two_places(probable_base())
    bundle["nodes"].append(node("maker", kind, chain_tier))
    return bundle


@pytest.mark.parametrize(("kind", "chain_tier"), [("actor", None), ("facility", 2)])
def test_r15b_fails_for_probable_claim_on_a_process_of_a_firm(
    kind: str, chain_tier: object
) -> None:
    bundle = _with_firm(kind, chain_tier)
    bundle["processes"] = [process("maker-step", node_id="maker", claim_ids=["frame-typical"])]
    assert "probable_claim_on_firm_via" in codes(bundle)


@pytest.mark.parametrize(("kind", "chain_tier"), [("actor", None), ("facility", 2)])
def test_r15b_fails_for_probable_claim_on_a_route_through_a_firm(
    kind: str, chain_tier: object
) -> None:
    bundle = _with_firm(kind, chain_tier)
    bundle["routes"] = [
        route("typical-leg", tier="probable", node_ids=["maker"], claim_ids=["frame-typical"])
    ]
    assert "probable_claim_on_firm_via" in codes(bundle)


@pytest.mark.parametrize(("kind", "chain_tier"), [("actor", None), ("facility", 2)])
def test_r15b_fails_for_probable_claim_on_a_place_that_names_a_firm(
    kind: str, chain_tier: object
) -> None:
    bundle = _with_firm(kind, chain_tier)
    bundle["places"].append(place("maker-place", "US", node_ids=["maker"]))
    bundle["places"][-1]["claim_ids"] = ["frame-typical"]
    bundle["places"][-1]["precision"] = "country"
    assert "probable_claim_on_firm_via" in codes(bundle)


def test_r15b_passes_for_cited_claims_on_firm_processes_and_routes() -> None:
    bundle = _with_firm("actor", None)
    bundle["processes"] = [process("maker-step", node_id="maker", claim_ids=["frame-material"])]
    bundle["routes"] = [route("maker-leg", node_ids=["maker"], claim_ids=["frame-material"])]
    assert "probable_claim_on_firm_via" not in codes(bundle)


def test_r15b_passes_for_probable_claim_on_a_component_process_and_route() -> None:
    bundle = with_two_places(probable_base())
    for fixture_place in bundle["places"]:
        fixture_place["precision"] = "country"
    bundle["processes"] = [process("frame-step", node_id="frame", claim_ids=["frame-typical"])]
    bundle["routes"] = [route("typical-leg", tier="probable", claim_ids=["frame-typical"])]
    assert "probable_claim_on_firm_via" not in codes(bundle)


# R16a: an unknown claim may not support an edge or a route.


def _unknown_claim() -> dict[str, Any]:
    return claim(
        "origin-unknown",
        "frame",
        status="unknown",
        statement="Origin of this frame is not established.",
        citations=[],
    )


def test_r16a_passes_when_unknown_claim_only_sits_on_a_node() -> None:
    bundle = valid_bundle()
    attach(bundle, _unknown_claim())
    assert "unknown_claim_on_line" not in codes(bundle)


def test_r16a_fails_when_an_edge_rests_on_an_unknown_claim() -> None:
    bundle = valid_bundle()
    attach(bundle, _unknown_claim())
    bundle["edges"][0]["claim_ids"].append("origin-unknown")
    assert "unknown_claim_on_line" in codes(bundle)


def test_r16a_fails_when_a_route_rests_on_an_unknown_claim() -> None:
    bundle = with_two_places(valid_bundle())
    attach(bundle, _unknown_claim())
    bundle["routes"] = [route("guess-leg", claim_ids=["origin-unknown"])]
    assert "unknown_claim_on_line" in codes(bundle)


# R16b: an inference may not rest on a probable claim, directly or through its premises.


def _inference(claim_id: str, premises: list[str]) -> dict[str, Any]:
    record = claim(claim_id, "frame", status="inferred")
    record["premise_claim_ids"] = premises
    return record


def test_r16b_passes_for_inference_resting_on_cited_premise() -> None:
    bundle = probable_base()
    attach(bundle, _inference("frame-inferred", ["frame-material"]))
    assert "inferred_from_probable" not in codes(bundle)


def test_r16b_fails_for_inference_resting_directly_on_probable_claim() -> None:
    bundle = probable_base()
    attach(bundle, _inference("frame-inferred", ["frame-typical"]))
    assert "inferred_from_probable" in codes(bundle)


def test_r16b_fails_when_the_probable_premise_is_further_up_the_chain() -> None:
    bundle = probable_base()
    attach(bundle, _inference("middle", ["frame-typical"]))
    attach(bundle, _inference("top", ["middle"]))
    found = [
        f["path"]
        for f in validate_bundle(bundle)["findings"]
        if f["code"] == "inferred_from_probable"
    ]
    assert len(found) == 2


def test_r16b_fails_for_inference_in_a_cycle_that_contains_a_probable_claim() -> None:
    bundle = probable_base()
    attach(bundle, _inference("loop-a", ["loop-b"]))
    attach(bundle, _inference("loop-b", ["loop-a", "frame-typical"]))
    assert "inferred_from_probable" in codes(bundle)


# R19a: an edge joins two different nodes.


def test_r19a_passes_for_edge_between_two_nodes() -> None:
    assert_ok(valid_bundle())


def test_r19a_fails_for_edge_from_a_node_to_itself() -> None:
    bundle = valid_bundle()
    bundle["edges"][0]["target"] = "frame"
    assert "edge_self" in codes(bundle)


# R19b: the edge graph has no cycle, except through context edges.


def _edge(edge_id: str, source: str, target: str, relationship: str = "supplies") -> dict[str, Any]:
    return {
        "id": edge_id,
        "source": source,
        "target": target,
        "relationship": relationship,
        "claim_ids": ["frame-material"],
    }


def _two_node_bundle() -> dict[str, Any]:
    bundle = valid_bundle()
    bundle["nodes"].append(node("hub", "component", 1))
    return bundle


def test_r19b_passes_for_acyclic_edges() -> None:
    bundle = _two_node_bundle()
    bundle["edges"].append(_edge("hub-frame", "hub", "frame"))
    assert "edge_cycle" not in codes(bundle)


def test_r19b_fails_for_two_node_loop() -> None:
    bundle = _two_node_bundle()
    bundle["edges"].append(_edge("back", "bike", "frame"))
    assert "edge_cycle" in codes(bundle)


def test_r19b_reports_one_finding_per_component() -> None:
    bundle = valid_bundle()
    for name in ("a", "b", "c", "d"):
        bundle["nodes"].append(node(name, "component", 1))
    bundle["edges"] += [
        _edge("ab", "a", "b"),
        _edge("bc", "b", "c"),
        _edge("ca", "c", "a"),
        _edge("cd", "c", "d"),
        _edge("da", "d", "a"),
    ]
    cycles = [f for f in validate_bundle(bundle)["findings"] if f["code"] == "edge_cycle"]
    assert len(cycles) == 1
    assert "->" in cycles[0]["message"]


def test_r19b_ignores_context_edges_that_close_a_loop() -> None:
    bundle = _two_node_bundle()
    bundle["edges"].append(_edge("back", "bike", "frame", "customs_context"))
    bundle["edges"].append(_edge("back-only", "bike", "frame", "listing_context_only"))
    assert "edge_cycle" not in codes(bundle)


def test_r19b_still_reports_a_loop_of_non_context_edges_beside_context_edges() -> None:
    bundle = _two_node_bundle()
    bundle["edges"].append(_edge("back", "bike", "frame", "customs_context"))
    bundle["edges"].append(_edge("forward", "frame", "bike", "supplies"))
    bundle["edges"].append(_edge("again", "bike", "frame", "supplies"))
    assert "edge_cycle" in codes(bundle)


# R19c: a claim does not conflict with itself.


def test_r19c_passes_for_claim_that_conflicts_with_another() -> None:
    bundle = valid_bundle()
    other = copy.deepcopy(bundle["claims"][0])
    other.update(id="other-material", conflicts_with=["frame-material"])
    bundle["claims"][0]["conflicts_with"] = ["other-material"]
    bundle["nodes"][1]["claim_ids"].append("other-material")
    bundle["claims"].append(other)
    assert "claim_self_conflict" not in codes(bundle)


def test_r19c_fails_for_claim_listing_itself() -> None:
    bundle = valid_bundle()
    bundle["claims"][0]["conflicts_with"] = ["frame-material"]
    assert "claim_self_conflict" in codes(bundle)


def test_r15b_ignores_a_firm_process_whose_claim_list_is_malformed() -> None:
    bundle = _with_firm("actor", None)
    bundle["processes"] = [process("maker-step", node_id="maker", claim_ids=None)]
    found = codes(bundle)
    assert "process_claims" in found
    assert "probable_claim_on_firm_via" not in found
