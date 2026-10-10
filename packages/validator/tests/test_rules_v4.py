"""Passing and failing cases for schema 2.1 rules N1 to N7, and the 2.0 and 2.1 key sets (R18)."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import pytest

from scv_validator import validate_bundle
from scv_validator.rules_v4 import is_one_sentence
from tests.support import attach, claim, node, probable_claim, valid_bundle

# Fixed so the future-timestamp check does not depend on the day the suite runs.
NOW = datetime(2026, 10, 12, tzinfo=UTC)
SUMMARY = "A fictional bicycle used only to test the gate, in one plain sentence."
LATER = "2026-10-11T03:00:00Z"


def codes(bundle: object) -> set[str]:
    return {finding["code"] for finding in validate_bundle(bundle, now=NOW)["findings"]}


def v21() -> dict[str, Any]:
    """A schema 2.1 bundle that passes every rule. Its frame node leads with its one claim."""
    bundle = valid_bundle()
    bundle.update(
        schema_version="2.1",
        number=1,
        category="Road bicycle",
        summary=SUMMARY,
        revised_at=LATER,
    )
    bundle["nodes"][1]["lead_claim_ids"] = ["frame-material"]
    return bundle


def node_of(bundle: dict[str, Any], node_id: str) -> dict[str, Any]:
    return next(item for item in bundle["nodes"] if item["id"] == node_id)


def add_node(bundle: dict[str, Any], record: dict[str, Any]) -> None:
    bundle["nodes"].append(record)


def edge(
    edge_id: str, source: str, target: str, relationship: str, claim_ids: list[str]
) -> dict[str, Any]:
    return {
        "id": edge_id,
        "source": source,
        "target": target,
        "relationship": relationship,
        "claim_ids": claim_ids,
    }


def test_a_valid_2_1_bundle_passes_every_rule() -> None:
    assert validate_bundle(v21(), now=NOW)["ok"] is True


def test_a_2_0_bundle_without_the_new_fields_still_passes() -> None:
    assert validate_bundle(valid_bundle(), now=NOW)["ok"] is True


def test_the_journey_and_the_leads_of_a_non_hero_node_are_optional() -> None:
    bundle = v21()
    assert "journey" not in bundle
    assert "lead_claim_ids" not in bundle["nodes"][0]
    assert validate_bundle(bundle, now=NOW)["ok"] is True


# ---- R1 and R18: the key sets follow the version ------------------------------------------


@pytest.mark.parametrize("field", ["number", "category", "summary", "revised_at", "journey"])
def test_a_2_0_bundle_may_not_carry_a_2_1_field(field: str) -> None:
    bundle = valid_bundle()
    bundle[field] = {"explode_title": "A", "overview_title": "B"} if field == "journey" else 1
    assert "unknown_field" in codes(bundle)


def test_a_2_0_node_may_not_carry_lead_claims() -> None:
    bundle = valid_bundle()
    bundle["nodes"][1]["lead_claim_ids"] = ["frame-material"]
    assert "unknown_field" in codes(bundle)


def test_a_2_1_bundle_rejects_a_key_nobody_names() -> None:
    bundle = v21()
    bundle["nodes"][1]["lead_claim_notes"] = "extra"
    bundle["journey"] = {"explode_title": "A title", "overview_title": "A title", "extra": "x"}
    assert "unknown_field" in codes(bundle)


def test_a_2_1_journey_with_a_missing_title_has_a_journey_shape_finding() -> None:
    bundle = v21()
    bundle["journey"] = {"explode_title": "Only one title"}
    assert "journey_shape" in codes(bundle)


# ---- N1: number -----------------------------------------------------------------------------


@pytest.mark.parametrize("value", [0, -1, True, "1", 1.5, None])
def test_n1_refuses_a_number_that_is_not_a_positive_integer(value: object) -> None:
    bundle = v21()
    bundle["number"] = value
    assert "item_number" in codes(bundle)


def test_n1_refuses_a_2_1_bundle_without_a_number() -> None:
    bundle = v21()
    del bundle["number"]
    assert "item_number" in codes(bundle)


def test_n1_accepts_a_large_positive_number() -> None:
    bundle = v21()
    bundle["number"] = 1000
    assert "item_number" not in codes(bundle)


# ---- N2: summary ----------------------------------------------------------------------------


def test_n2_accepts_twenty_and_one_hundred_sixty_characters() -> None:
    lower = v21()
    lower["summary"] = "A" + "b" * 18 + "."
    upper = v21()
    upper["summary"] = "A" + "b" * 158 + "."
    assert len(lower["summary"]) == 20
    assert len(upper["summary"]) == 160
    assert "summary_length" not in codes(lower)
    assert "summary_length" not in codes(upper)


@pytest.mark.parametrize("summary", ["A" + "b" * 17 + "!", "A" + "b" * 159 + "."])
def test_n2_refuses_nineteen_and_one_hundred_sixty_one_characters(summary: str) -> None:
    bundle = v21()
    bundle["summary"] = summary
    assert "summary_length" in codes(bundle)


def test_n2_refuses_a_missing_summary() -> None:
    bundle = v21()
    del bundle["summary"]
    assert "summary_length" in codes(bundle)


def test_n2_refuses_a_summary_without_letters_or_digits() -> None:
    bundle = v21()
    bundle["summary"] = "!" * 25
    assert "text_not_meaningful" in codes(bundle)


@pytest.mark.parametrize(
    "summary",
    [
        "A carbon road bike sold in San Francisco",
        "One sentence here. And a second one follows it.",
        "First line of the text.\nSecond line of the text.",
        "A bike that is traced and sold, with two parts? Yes.",
    ],
)
def test_n2_refuses_a_summary_that_is_not_one_sentence(summary: str) -> None:
    bundle = v21()
    bundle["summary"] = summary
    assert "summary_sentence" in codes(bundle)


def test_is_one_sentence_needs_a_full_stop_and_no_break() -> None:
    assert is_one_sentence("One sentence, one full stop.")
    assert is_one_sentence("Made by Acme vs. Beta in Taiwan, traced for the owner.")
    assert not is_one_sentence("")
    assert not is_one_sentence("No closing mark")
    assert not is_one_sentence("Is it one sentence?")
    assert not is_one_sentence("Two. Sentences here.")
    assert not is_one_sentence("Line one.\rLine two.")


# ---- N3: category ---------------------------------------------------------------------------


def test_n3_accepts_a_category_of_forty_characters() -> None:
    bundle = v21()
    bundle["category"] = "C" * 40
    assert "category_length" not in codes(bundle)


@pytest.mark.parametrize("category", ["", "C" * 41])
def test_n3_refuses_an_empty_or_long_category(category: str) -> None:
    bundle = v21()
    bundle["category"] = category
    assert "category_length" in codes(bundle)


def test_n3_refuses_a_category_without_letters_or_digits() -> None:
    bundle = v21()
    bundle["category"] = "   "
    assert "text_not_meaningful" in codes(bundle)


# ---- N4: revised_at ------------------------------------------------------------------------


def test_n4_refuses_a_revision_earlier_than_research() -> None:
    bundle = v21()
    bundle["revised_at"] = "2026-01-01T00:00:00Z"
    assert "revised_before_researched" in codes(bundle)


def test_n4_refuses_a_revision_time_without_a_timezone() -> None:
    bundle = v21()
    bundle["revised_at"] = "2026-10-11T03:00:00"
    assert "invalid_timestamp" in codes(bundle)


def test_n4_refuses_a_missing_revision_time() -> None:
    bundle = v21()
    del bundle["revised_at"]
    assert "invalid_timestamp" in codes(bundle)


def test_n4_refuses_a_revision_time_in_the_future() -> None:
    bundle = v21()
    bundle["revised_at"] = "2030-01-01T00:00:00Z"
    assert "timestamp_in_future" in codes(bundle)


def test_n4_accepts_a_revision_equal_to_research() -> None:
    bundle = v21()
    bundle["revised_at"] = bundle["researched_at"]
    assert "revised_before_researched" not in codes(bundle)


# ---- N5: lead claims ------------------------------------------------------------------------


def test_n5_accepts_a_lead_on_the_node_and_on_a_material_upstream_of_it() -> None:
    bundle = v21()
    add_node(bundle, node("frame-material", "material", 3))
    bundle["claims"].append(probable_claim("frame-industry", "frame-material"))
    node_of(bundle, "frame-material")["claim_ids"] = ["frame-industry"]
    bundle["edges"].append(
        edge("material-in-frame", "frame-material", "frame", "material_for", ["frame-industry"])
    )
    node_of(bundle, "frame")["lead_claim_ids"] = ["frame-material", "frame-industry"]
    assert "lead_claim_subject" not in codes(bundle)


def test_n5_accepts_a_lead_about_a_node_several_edges_upstream() -> None:
    bundle = v21()
    add_node(bundle, node("grand", "material", 3))
    add_node(bundle, node("mid", "material", 3))
    attach(bundle, claim("grand-claim", "grand", statement="The grandparent is listed."))
    bundle["edges"].extend(
        [
            edge("g-m", "grand", "mid", "material_for", ["grand-claim"]),
            edge("m-f", "mid", "frame", "material_for", ["frame-material"]),
        ]
    )
    node_of(bundle, "frame")["lead_claim_ids"] = ["grand-claim"]
    assert "lead_claim_subject" not in codes(bundle)


def test_n5_refuses_a_lead_about_an_unconnected_node() -> None:
    bundle = v21()
    add_node(bundle, node("wheel", "component", 1))
    attach(bundle, claim("wheel-claim", "wheel"))
    node_of(bundle, "frame")["lead_claim_ids"] = ["wheel-claim"]
    assert "lead_claim_subject" in codes(bundle)


def test_n5_ignores_a_context_edge_when_walking_upstream() -> None:
    bundle = v21()
    add_node(bundle, node("ctx", "actor", None))
    attach(bundle, claim("ctx-claim", "ctx"))
    bundle["edges"].append(edge("ctx-frame", "ctx", "frame", "brand_context", ["ctx-claim"]))
    node_of(bundle, "frame")["lead_claim_ids"] = ["ctx-claim"]
    assert "lead_claim_subject" in codes(bundle)


def test_n5_survives_a_cycle_in_the_walk() -> None:
    bundle = v21()
    add_node(bundle, node("loop", "material", 3))
    attach(bundle, claim("loop-claim", "loop"))
    bundle["edges"].extend(
        [
            edge("loop-frame", "loop", "frame", "material_for", ["loop-claim"]),
            edge("frame-loop", "frame", "loop", "material_for", ["frame-material"]),
        ]
    )
    node_of(bundle, "frame")["lead_claim_ids"] = ["loop-claim", "frame-material"]
    findings = {finding["code"] for finding in validate_bundle(bundle, now=NOW)["findings"]}
    assert "lead_claim_subject" not in findings
    assert "edge_cycle" in findings


def test_n5_refuses_more_than_three_leads() -> None:
    bundle = v21()
    for index in range(3):
        attach(bundle, claim(f"extra-{index}", "frame", statement=f"Extra claim {index}."))
    node_of(bundle, "frame")["lead_claim_ids"] = ["frame-material", "extra-0", "extra-1", "extra-2"]
    assert "lead_claims_limit" in codes(bundle)


def test_n5_accepts_three_leads() -> None:
    bundle = v21()
    for index in range(2):
        attach(bundle, claim(f"extra-{index}", "frame", statement=f"Extra claim {index}."))
    node_of(bundle, "frame")["lead_claim_ids"] = ["frame-material", "extra-0", "extra-1"]
    assert "lead_claims_limit" not in codes(bundle)


def test_n5_refuses_a_repeated_lead() -> None:
    bundle = v21()
    node_of(bundle, "frame")["lead_claim_ids"] = ["frame-material", "frame-material"]
    assert "lead_claims_duplicate" in codes(bundle)


@pytest.mark.parametrize("leads", ["frame-material", ["frame-material", 3], None])
def test_n5_refuses_a_lead_field_that_is_not_a_list_of_strings(leads: object) -> None:
    bundle = v21()
    node_of(bundle, "frame")["lead_claim_ids"] = leads
    assert "lead_claims_array" in codes(bundle)


def test_n5_refuses_a_lead_that_names_no_claim() -> None:
    bundle = v21()
    node_of(bundle, "frame")["lead_claim_ids"] = ["no-such-claim"]
    assert "lead_claim_unknown" in codes(bundle)


def test_n5_refuses_a_lead_whose_claim_is_unknown() -> None:
    bundle = v21()
    attach(
        bundle,
        claim(
            "frame-unknown",
            "frame",
            status="unknown",
            statement="Unverified: the frame's plant is not established.",
            citations=[],
        ),
    )
    node_of(bundle, "frame")["lead_claim_ids"] = ["frame-unknown"]
    assert "lead_claim_unknown_status" in codes(bundle)


def test_a_lead_list_on_a_node_that_is_not_hero_is_checked_too() -> None:
    bundle = v21()
    add_node(bundle, node("wheel", "component", 1))
    node_of(bundle, "wheel")["lead_claim_ids"] = ["frame-material"]
    assert "lead_claim_subject" in codes(bundle)


# ---- N6: hero leads -------------------------------------------------------------------------


def test_n6_refuses_a_hero_without_a_lead() -> None:
    bundle = v21()
    del node_of(bundle, "frame")["lead_claim_ids"]
    assert "hero_without_lead" in codes(bundle)


def test_n6_refuses_a_hero_with_an_empty_lead_list() -> None:
    bundle = v21()
    node_of(bundle, "frame")["lead_claim_ids"] = []
    assert "hero_without_lead" in codes(bundle)


def test_n6_does_not_apply_to_a_2_0_bundle() -> None:
    assert "hero_without_lead" not in codes(valid_bundle())


# ---- N7: journey titles ---------------------------------------------------------------------


def test_n7_accepts_a_title_of_sixty_characters() -> None:
    bundle = v21()
    bundle["journey"] = {"explode_title": "T" * 60, "overview_title": "Overview of the sources"}
    assert "journey_title_length" not in codes(bundle)


@pytest.mark.parametrize("title", ["", "T" * 61, 7])
def test_n7_refuses_an_empty_long_or_non_text_title(title: object) -> None:
    bundle = v21()
    bundle["journey"] = {"explode_title": title, "overview_title": "Overview"}
    assert "journey_title_length" in codes(bundle)


def test_n7_refuses_a_title_without_letters_or_digits() -> None:
    bundle = v21()
    bundle["journey"] = {"explode_title": "...", "overview_title": "Overview"}
    assert "text_not_meaningful" in codes(bundle)


@pytest.mark.parametrize("journey", [None, "title", ["a", "b"]])
def test_n7_refuses_a_journey_that_is_not_an_object_with_two_titles(journey: object) -> None:
    bundle = v21()
    bundle["journey"] = journey
    assert "journey_shape" in codes(bundle)


def test_findings_for_a_2_1_bundle_point_at_the_fields_they_name() -> None:
    bundle = v21()
    bundle["number"] = 0
    paths = {
        finding["path"]
        for finding in validate_bundle(bundle, now=NOW)["findings"]
        if finding["code"] == "item_number"
    }
    assert paths == {"$.number"}
