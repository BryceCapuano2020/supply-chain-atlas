"""Passing and failing cases for schema 2.0 rules R1 to R13."""

from __future__ import annotations

from typing import Any

import pytest

from scv_validator import validate_bundle
from tests.support import (
    attach,
    codes,
    node,
    place,
    probable_claim,
    process,
    route,
    valid_bundle,
    with_two_places,
)


def probable_base() -> dict[str, Any]:
    """Valid bundle with one industry-level claim on the frame component."""
    bundle = valid_bundle()
    attach(bundle, probable_claim("frame-typical", "frame"))
    return bundle


def assert_ok(bundle: dict[str, Any]) -> None:
    report = validate_bundle(bundle)
    assert report["ok"], report["findings"]


# R1: schema_version must be "2.0", "2.1" or "2.2".


def test_r1_passes_for_schema_2_0() -> None:
    assert_ok(valid_bundle())


@pytest.mark.parametrize("version", ["1.0", "2.3", "2", None, 2.0])
def test_r1_fails_for_any_other_schema_version(version: object) -> None:
    bundle = valid_bundle()
    bundle["schema_version"] = version
    assert "schema_version_mismatch" in codes(bundle)


# R2: every claim has a tier; tier == probable iff status and scope say industry-level.


def test_r2_passes_for_coherent_probable_claim() -> None:
    assert_ok(probable_base())


def test_r2_fails_when_tier_is_missing() -> None:
    bundle = valid_bundle()
    del bundle["claims"][0]["tier"]
    assert "claim_tier" in codes(bundle)


def test_r2_fails_when_tier_is_not_a_known_value() -> None:
    bundle = valid_bundle()
    bundle["claims"][0]["tier"] = "maybe"
    assert "claim_tier" in codes(bundle)


def test_r2_fails_when_probable_tier_has_a_documented_status() -> None:
    bundle = valid_bundle()
    bundle["claims"][0]["tier"] = "probable"
    assert "tier_status_mismatch" in codes(bundle)


def test_r2_fails_when_industry_scope_is_cited_as_cited() -> None:
    bundle = probable_base()
    bundle["claims"][1]["tier"] = "cited"
    assert "tier_status_mismatch" in codes(bundle)


def test_r2_fails_for_probable_claim_without_citation() -> None:
    bundle = probable_base()
    bundle["claims"][1]["citations"] = []
    assert "claim_without_citation" in codes(bundle)


# R3: a probable claim may not be pinned on an actor or facility.


def test_r3_passes_for_probable_claim_on_component() -> None:
    assert "probable_claim_on_firm" not in codes(probable_base())


@pytest.mark.parametrize(
    ("kind", "chain_tier"), [("actor", None), ("facility", 2)], ids=["actor", "facility"]
)
def test_r3_fails_for_probable_claim_on_firm(kind: str, chain_tier: object) -> None:
    bundle = valid_bundle()
    bundle["nodes"].append(node("maker", kind, chain_tier))
    attach(bundle, probable_claim("maker-typical", "maker"))
    assert "probable_claim_on_firm" in codes(bundle)


# R4: node kind is one of five, and chain_tier matches the kind.


def test_r4_passes_for_every_kind_with_its_chain_tier() -> None:
    bundle = valid_bundle()
    bundle["nodes"] += [
        node("widget-material", "material", 3),
        node("widget-plant", "facility", 2),
        node("widget-maker", "actor", None),
        node("widget-part", "component", 1),
    ]
    assert "bad_chain_tier" not in codes(bundle)
    assert "node_kind" not in codes(bundle)


def test_r4_fails_for_unknown_node_kind() -> None:
    bundle = valid_bundle()
    bundle["nodes"].append(node("widget", "gadget", 1))
    assert "node_kind" in codes(bundle)


@pytest.mark.parametrize(
    ("kind", "chain_tier"),
    [
        ("product", 1),
        ("component", 2),
        ("material", 2),
        ("facility", 0),
        ("actor", 4),
        ("actor", True),
        ("component", "1"),
    ],
)
def test_r4_fails_for_chain_tier_that_contradicts_kind(kind: str, chain_tier: object) -> None:
    bundle = valid_bundle()
    bundle["nodes"].append(node("widget", kind, chain_tier))
    assert "bad_chain_tier" in codes(bundle)


def test_r4_fails_when_chain_tier_key_is_missing() -> None:
    bundle = valid_bundle()
    del bundle["nodes"][1]["chain_tier"]
    assert "bad_chain_tier" in codes(bundle)


# R5: place country is two uppercase letters.


def test_r5_passes_for_two_letter_uppercase_countries() -> None:
    bundle = valid_bundle()
    bundle["places"] = [place("origin-a", "US"), place("origin-b", "KH")]
    assert "bad_country" not in codes(bundle)


@pytest.mark.parametrize("country", ["usa", "U", "U S", "Us", "", None, 840])
def test_r5_fails_for_malformed_country(country: object) -> None:
    bundle = valid_bundle()
    bundle["places"] = [place("origin-a", "US")]
    bundle["places"][0]["country"] = country
    assert "bad_country" in codes(bundle)


# R6: processes.


def _with_process(**fields: Any) -> dict[str, Any]:
    bundle = with_two_places(valid_bundle())
    bundle["processes"] = [process("frame-cut", **fields)]
    return bundle


def test_r6_passes_for_a_valid_process_step() -> None:
    assert_ok(_with_process(place_id="origin-a"))


def test_r6_fails_for_unknown_node() -> None:
    assert "process_node" in codes(_with_process(node_id="ghost"))


@pytest.mark.parametrize("order", [0, -1, "1", True, 1.5, None])
def test_r6_fails_for_non_positive_or_non_integer_order(order: object) -> None:
    assert "process_order" in codes(_with_process(order=order))


def test_r6_fails_when_two_steps_share_order_on_one_node() -> None:
    bundle = _with_process()
    bundle["processes"].append(process("frame-weld", order=1))
    assert "process_order_duplicate" in codes(bundle)


def test_r6_fails_for_step_without_claims() -> None:
    assert "process_claims" in codes(_with_process(claim_ids=[]))


def test_r6_fails_for_step_with_unknown_claim() -> None:
    assert "missing_reference" in codes(_with_process(claim_ids=["ghost-claim"]))


def test_r6_fails_for_unknown_place() -> None:
    assert "process_place" in codes(_with_process(place_id="nowhere"))


def test_r6_fails_for_duplicate_process_id() -> None:
    bundle = _with_process()
    bundle["processes"].append(process("frame-cut", order=2))
    assert "duplicate_id" in codes(bundle)


# R7: routes.


def _with_route(**fields: Any) -> dict[str, Any]:
    bundle = with_two_places(valid_bundle())
    bundle["routes"] = [route("frame-leg", **fields)]
    return bundle


def test_r7_passes_for_cited_route_over_cited_claims() -> None:
    assert_ok(_with_route())


def test_r7_passes_for_probable_route_over_probable_claims() -> None:
    bundle = with_two_places(probable_base())
    # Both ends of a probable-only route are reached only by probable claims: country (R13).
    for fixture_place in bundle["places"]:
        fixture_place["precision"] = "country"
    bundle["routes"] = [route("typical-leg", tier="probable", claim_ids=["frame-typical"])]
    assert_ok(bundle)


def test_r7_fails_for_unknown_place() -> None:
    bundle = _with_route()
    bundle["routes"][0]["from_place_id"] = "ghost"
    assert "route_place" in codes(bundle)


def test_r7_fails_when_route_joins_a_place_to_itself() -> None:
    bundle = _with_route(to_place_id="origin-a")
    assert "route_places_equal" in codes(bundle)


def test_r7_fails_for_unknown_mode() -> None:
    assert "route_mode" in codes(_with_route(mode="boat"))


def test_r7_fails_for_route_without_nodes() -> None:
    assert "route_nodes" in codes(_with_route(node_ids=[]))


def test_r7_fails_for_route_without_claims() -> None:
    assert "route_claims" in codes(_with_route(claim_ids=[]))


def test_r7_fails_for_route_whose_claim_list_is_null() -> None:
    bundle = _with_route()
    bundle["routes"][0]["claim_ids"] = None
    assert "route_claims" in codes(bundle)


def test_r7_fails_for_unknown_tier() -> None:
    assert "route_tier" in codes(_with_route(tier="maybe"))


def test_r7_fails_when_cited_route_rests_on_probable_claim() -> None:
    bundle = with_two_places(probable_base())
    bundle["routes"] = [route("leg", tier="cited", claim_ids=["frame-typical"])]
    assert "route_tier_mismatch" in codes(bundle)


def test_r7_fails_when_probable_route_rests_only_on_cited_claims() -> None:
    assert "route_tier_mismatch" in codes(_with_route(tier="probable"))


def test_r7_fails_when_mixed_route_is_marked_cited() -> None:
    bundle = with_two_places(probable_base())
    bundle["routes"] = [
        route("mixed-leg", tier="cited", claim_ids=["frame-material", "frame-typical"])
    ]
    assert "route_tier_mismatch" in codes(bundle)


def test_r7_passes_when_mixed_route_is_marked_probable() -> None:
    bundle = with_two_places(probable_base())
    bundle["routes"] = [
        route("mixed-leg", tier="probable", claim_ids=["frame-material", "frame-typical"])
    ]
    assert_ok(bundle)


# R8: hero_node_ids is a non-empty list of component nodes.


def test_r8_passes_for_component_heroes() -> None:
    bundle = valid_bundle()
    bundle["hero_node_ids"] = ["frame"]
    assert_ok(bundle)


@pytest.mark.parametrize("heroes", [[], None, "frame"])
def test_r8_fails_for_missing_or_empty_hero_list(heroes: object) -> None:
    bundle = valid_bundle()
    bundle["hero_node_ids"] = heroes
    assert "hero_nodes" in codes(bundle)


def test_r8_fails_for_unknown_hero() -> None:
    bundle = valid_bundle()
    bundle["hero_node_ids"] = ["ghost"]
    assert "hero_node_unknown" in codes(bundle)


def test_r8_fails_for_hero_that_is_not_a_component() -> None:
    bundle = valid_bundle()
    bundle["hero_node_ids"] = ["bike"]
    assert "hero_node_kind" in codes(bundle)


# R9: illustration.


def test_r9_passes_for_valid_illustration() -> None:
    assert_ok(valid_bundle())


@pytest.mark.parametrize(
    "asset", ["../illustration.svg", "art/illustration.svg", "", " a.svg", "..", 3]
)
def test_r9_fails_for_asset_that_is_not_a_bare_file_name(asset: object) -> None:
    bundle = valid_bundle()
    bundle["illustration"]["asset"] = asset
    assert "illustration_asset" in codes(bundle)


@pytest.mark.parametrize(
    "view_box", [[0, 540], [1000], "1000x540", [1000, float("inf")], [True, 2]]
)
def test_r9_fails_for_view_box_that_is_not_two_positive_numbers(view_box: object) -> None:
    bundle = valid_bundle()
    bundle["illustration"]["view_box"] = view_box
    assert "illustration_view_box" in codes(bundle)


def test_r9_fails_for_part_group_id_that_is_not_an_svg_id() -> None:
    bundle = valid_bundle()
    bundle["illustration"]["parts"][0]["group_id"] = "frame group"
    assert "illustration_group_id" in codes(bundle)


def test_r9_fails_for_duplicate_group_id() -> None:
    bundle = valid_bundle()
    bundle["illustration"]["parts"].append(
        {"node_id": "frame", "group_id": "frame", "explode": {"dx": 1, "dy": 1}}
    )
    assert "illustration_group_duplicate" in codes(bundle)


def test_r9_allows_several_parts_for_one_node() -> None:
    bundle = valid_bundle()
    bundle["nodes"].append(node("wheelset", "component", 1))
    bundle["illustration"]["parts"] += [
        {"node_id": "wheelset", "group_id": "wheel-front", "explode": {"dx": -80, "dy": 0}},
        {"node_id": "wheelset", "group_id": "wheel-rear", "explode": {"dx": 80, "dy": 0}},
    ]
    assert_ok(bundle)


def test_r9_fails_for_group_id_shared_by_parts_of_different_nodes() -> None:
    bundle = valid_bundle()
    bundle["nodes"].append(node("wheelset", "component", 1))
    bundle["illustration"]["parts"].append(
        {"node_id": "wheelset", "group_id": "frame", "explode": {"dx": 1, "dy": 1}}
    )
    assert "illustration_group_duplicate" in codes(bundle)


def test_r9_fails_for_part_on_an_actor() -> None:
    bundle = valid_bundle()
    bundle["nodes"].append(node("maker", "actor", None))
    bundle["illustration"]["parts"][0]["node_id"] = "maker"
    assert "illustration_part_node" in codes(bundle)


def test_r9_fails_for_part_without_numeric_explode() -> None:
    bundle = valid_bundle()
    bundle["illustration"]["parts"][0]["explode"] = {"dx": "left", "dy": 0}
    assert "illustration_explode" in codes(bundle)


def test_r9_fails_when_parts_is_not_an_array() -> None:
    bundle = valid_bundle()
    bundle["illustration"]["parts"] = None
    assert "illustration_parts" in codes(bundle)


def test_r9_fails_when_illustration_is_missing() -> None:
    bundle = valid_bundle()
    del bundle["illustration"]
    assert "illustration" in codes(bundle)


# R10: an edge supported only by probable claims may not join an actor or facility.


def test_r10_passes_for_probable_edge_between_components() -> None:
    bundle = probable_base()
    bundle["edges"].append(
        {
            "id": "typical-frame-bike",
            "source": "frame",
            "target": "bike",
            "relationship": "typical_component",
            "claim_ids": ["frame-typical"],
        }
    )
    assert "probable_edge_to_firm" not in codes(bundle)


FIRM_NODES = [("actor", None), ("facility", 2)]


def _firm_edge(kind: str, chain_tier: object, claim_ids: list[str]) -> dict[str, Any]:
    """A bundle with a firm node that supplies the frame through the given edge claims."""
    bundle = probable_base()
    bundle["nodes"].append(node("maker", kind, chain_tier))
    bundle["edges"].append(
        {
            "id": "maker-frame",
            "source": "maker",
            "target": "frame",
            "relationship": "supplies",
            "claim_ids": claim_ids,
        }
    )
    return bundle


@pytest.mark.parametrize(("kind", "chain_tier"), FIRM_NODES, ids=["actor", "facility"])
def test_r10_fails_for_all_probable_edge_into_a_firm(kind: str, chain_tier: object) -> None:
    bundle = _firm_edge(kind, chain_tier, ["frame-typical"])
    assert "probable_edge_to_firm" in codes(bundle)


@pytest.mark.parametrize(("kind", "chain_tier"), FIRM_NODES, ids=["actor", "facility"])
def test_r10_fails_for_mixed_edge_into_a_firm(kind: str, chain_tier: object) -> None:
    bundle = _firm_edge(kind, chain_tier, ["frame-material", "frame-typical"])
    assert "probable_edge_to_firm" in codes(bundle)


@pytest.mark.parametrize(("kind", "chain_tier"), FIRM_NODES, ids=["actor", "facility"])
def test_r10_passes_for_all_cited_edge_into_a_firm(kind: str, chain_tier: object) -> None:
    bundle = _firm_edge(kind, chain_tier, ["frame-material"])
    assert "probable_edge_to_firm" not in codes(bundle)


# R11: every place lists at least one existing node; route and process references must exist.


def test_r11_passes_when_each_place_lists_an_existing_node() -> None:
    assert_ok(with_two_places(valid_bundle()))


@pytest.mark.parametrize("node_ids", [[], ["ghost"], None], ids=["empty", "unknown", "null"])
def test_r11_fails_when_place_lists_no_existing_node(node_ids: list[str] | None) -> None:
    bundle = valid_bundle()
    bundle["places"] = [place("origin-a", "US")]
    bundle["places"][0]["node_ids"] = node_ids
    assert "place_orphan" in codes(bundle)


def test_r11_passes_when_one_listed_node_exists() -> None:
    bundle = valid_bundle()
    bundle["places"] = [place("origin-a", "US", node_ids=["ghost", "frame"])]
    found = codes(bundle)
    assert "place_orphan" not in found
    assert "missing_reference" in found


def test_r11_route_and_process_place_references_must_exist() -> None:
    bundle = _with_route(to_place_id="nowhere")
    bundle["processes"] = [process("frame-cut", place_id="nowhere")]
    found = codes(bundle)
    assert "route_place" in found
    assert "process_place" in found


# R12: once illustration parts are listed, every hero node has at least one part.


def test_r12_passes_when_every_hero_has_a_part() -> None:
    assert_ok(valid_bundle())


def test_r12_passes_when_no_parts_are_listed() -> None:
    bundle = valid_bundle()
    bundle["illustration"]["parts"] = []
    bundle["nodes"].append(node("wheelset", "component", 1))
    bundle["hero_node_ids"] = ["frame", "wheelset"]
    assert "hero_without_part" not in codes(bundle)


def test_r12_fails_when_a_hero_has_no_part() -> None:
    bundle = valid_bundle()
    bundle["nodes"].append(node("wheelset", "component", 1))
    bundle["hero_node_ids"] = ["frame", "wheelset"]
    assert "hero_without_part" in codes(bundle)


def test_r12_passes_when_the_missing_hero_gains_a_part() -> None:
    bundle = valid_bundle()
    bundle["nodes"].append(node("wheelset", "component", 1))
    bundle["hero_node_ids"] = ["frame", "wheelset"]
    bundle["illustration"]["parts"].append(
        {"node_id": "wheelset", "group_id": "wheelset", "explode": {"dx": 0, "dy": 40}}
    )
    assert_ok(bundle)


# R13: a place reached only by probable claims is pinned no finer than country or region.


def _probable_place(precision: str, *, reached_by: str, claim_ids: list[str]) -> dict[str, Any]:
    """A place at origin-a, reached through its own claim_ids, a process or a route."""
    bundle = with_two_places(probable_base())
    bundle["places"][0]["precision"] = precision
    if reached_by == "place":
        bundle["places"][0]["claim_ids"] = claim_ids
    elif reached_by == "process":
        bundle["processes"] = [
            process("frame-typical-step", place_id="origin-a", claim_ids=claim_ids)
        ]
    else:
        bundle["routes"] = [
            route("typical-leg", tier="probable", claim_ids=claim_ids, from_place_id="origin-a")
        ]
    return bundle


@pytest.mark.parametrize("precision", ["country", "region"])
def test_r13_passes_for_probable_only_place_at_country_or_region(precision: str) -> None:
    bundle = _probable_place(precision, reached_by="place", claim_ids=["frame-typical"])
    assert_ok(bundle)


@pytest.mark.parametrize("precision", ["city", "site", "Country", ""])
@pytest.mark.parametrize("reached_by", ["place", "process", "route"])
def test_r13_fails_for_probable_only_place_pinned_finer(precision: str, reached_by: str) -> None:
    bundle = _probable_place(precision, reached_by=reached_by, claim_ids=["frame-typical"])
    assert "probable_place_precision" in codes(bundle)


def test_r13_passes_for_city_place_with_a_cited_claim() -> None:
    bundle = _probable_place("city", reached_by="place", claim_ids=["frame-material"])
    assert_ok(bundle)


def test_r13_passes_for_city_place_with_mixed_claims() -> None:
    bundle = _probable_place(
        "city", reached_by="process", claim_ids=["frame-material", "frame-typical"]
    )
    assert "probable_place_precision" not in codes(bundle)
