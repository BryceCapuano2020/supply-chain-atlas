"""scripts/merge_findings.py and research/<id>/meta.json: catalog fields, lead claims and journey.

Every case runs on the synthetic product from test_merge_findings.py, in a temporary repository.
The violations the merge reports must agree with the gate, so a bundle the merge writes is checked
by validate_bundle as well.
"""

from __future__ import annotations

import copy
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest

from scv_validator import validate_bundle
from tests.support import load_script
from tests.test_merge_findings import (
    PRODUCT,
    build_repo,
    bundle_of,
    edit,
    findings_document,
    read_json,
    run,
    write_json,
)

merge = load_script("merge_findings")

NOW = datetime(2026, 10, 12, tzinfo=UTC)


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    return build_repo(tmp_path)


def meta_path(root: Path) -> Path:
    return root / "research" / PRODUCT / "meta.json"


def set_meta(root: Path, doc: Any) -> None:
    write_json(meta_path(root), doc)


def change_meta(root: Path, change: Any) -> None:
    doc = copy.deepcopy(read_json(meta_path(root)))
    change(doc)
    set_meta(root, doc)


def test_a_valid_meta_builds_a_bundle_the_gate_accepts(repo: Path) -> None:
    assert run(repo) == 0
    report = validate_bundle(bundle_of(repo), now=NOW)
    assert report["ok"], report["findings"]


def test_the_catalog_fields_are_written_in_contract_order(repo: Path) -> None:
    run(repo)
    keys = list(bundle_of(repo))
    assert keys[:11] == [
        "schema_version",
        "id",
        "title",
        "subtitle",
        "number",
        "category",
        "summary",
        "researched_at",
        "revised_at",
        "product_scope",
        "journey",
    ]
    assert bundle_of(repo)["number"] == 7
    assert bundle_of(repo)["journey"] == {
        "explode_title": "One part, one claim",
        "overview_title": "The sources",
    }


def test_revised_at_defaults_to_the_research_time_and_takes_the_meta_time_when_later(
    repo: Path,
) -> None:
    run(repo)
    assert bundle_of(repo)["revised_at"] == bundle_of(repo)["researched_at"]
    change_meta(repo, lambda doc: doc.update(revised_at="2026-10-11T09:30:00Z"))
    run(repo)
    assert bundle_of(repo)["revised_at"] == "2026-10-11T09:30:00Z"


def test_a_node_lead_list_is_written_after_its_claim_ids(repo: Path) -> None:
    run(repo)
    frame = next(node for node in bundle_of(repo)["nodes"] if node["id"] == "frame")
    assert list(frame) == [
        "id",
        "label",
        "kind",
        "category",
        "chain_tier",
        "claim_ids",
        "lead_claim_ids",
        "hotspot",
    ]
    assert frame["lead_claim_ids"] == ["c-frame"]


def test_meta_without_a_journey_writes_no_journey_key(repo: Path) -> None:
    change_meta(repo, lambda doc: doc.pop("journey"))
    run(repo)
    assert "journey" not in bundle_of(repo)


# ---- shape: refused before anything is built -----------------------------------------------


def test_a_missing_meta_file_is_refused_with_a_pointer(repo: Path) -> None:
    meta_path(repo).unlink()
    with pytest.raises(SystemExit, match="meta.json is missing: every product needs"):
        run(repo)


@pytest.mark.parametrize(
    ("doc", "message"),
    [
        ([1, 2], "must be a JSON object"),
        ({"number": 1, "category": "C", "summary": "S", "extra": 1}, "outside the meta contract"),
        ({"number": 1, "category": "C"}, r"is missing \['summary'\]"),
        ({"number": 0, "category": "C", "summary": "S"}, "number must be a positive integer"),
        ({"number": True, "category": "C", "summary": "S"}, "number must be a positive integer"),
        ({"number": "1", "category": "C", "summary": "S"}, "number must be a positive integer"),
        ({"number": 1, "category": 3, "summary": "S"}, "category must be a string"),
        ({"number": 1, "category": "C", "summary": None}, "summary must be a string"),
        (
            {"number": 1, "category": "C", "summary": "S", "revised_at": 5},
            "revised_at must be an ISO-8601 string",
        ),
        (
            {"number": 1, "category": "C", "summary": "S", "journey": {"explode_title": "x"}},
            "journey must have exactly explode_title and overview_title",
        ),
        (
            {"number": 1, "category": "C", "summary": "S", "nodes": []},
            "nodes must be an object keyed by node id",
        ),
        (
            {
                "number": 1,
                "category": "C",
                "summary": "S",
                "nodes": {"frame": {"lead_claim_ids": "c"}},
            },
            r"nodes\.frame must have exactly lead_claim_ids",
        ),
        (
            {
                "number": 1,
                "category": "C",
                "summary": "S",
                "nodes": {"frame": {"lead_claim_ids": ["c-frame"], "note": "x"}},
            },
            r"nodes\.frame must have exactly lead_claim_ids",
        ),
        (
            {"number": 1, "category": "C", "summary": "S", "summary_facts": []},
            "summary_facts must be",
        ),
        (
            {
                "number": 1,
                "category": "C",
                "summary": "S",
                "summary_facts": {"candidate_sites": {"part": "frame"}},
            },
            "summary_facts must be",
        ),
        (
            {
                "number": 1,
                "category": "C",
                "summary": "S",
                "summary_facts": {"candidate_sites": {"part": "frame", "count": True}},
            },
            "summary_facts must be",
        ),
        (
            {
                "number": 1,
                "category": "C",
                "summary": "S",
                "summary_facts": {"candidate_sites": {"part": "frame", "count": -1}},
            },
            "summary_facts must be",
        ),
    ],
)
def test_a_malformed_meta_file_stops_the_run(repo: Path, doc: object, message: str) -> None:
    set_meta(repo, doc)
    with pytest.raises(SystemExit, match=message):
        run(repo)


# ---- a folder with no findings is a scaffold, and is never built ---------------------------


def test_a_scaffold_with_no_findings_is_refused_with_a_clear_message(repo: Path) -> None:
    write_json(
        repo / "research" / PRODUCT / "chapters.json", {"findings_files": [], "chapters": []}
    )
    with pytest.raises(SystemExit, match="has no findings yet"):
        run(repo)


# ---- the content rules, reported as violations on meta.json ---------------------------------


def violations(repo: Path, capsys: pytest.CaptureFixture[str]) -> str:
    with pytest.raises(SystemExit, match="integrity failure"):
        run(repo)
    return capsys.readouterr().out


@pytest.mark.parametrize(
    ("summary", "fragment"),
    [
        ("", "N2 summary is 0 characters"),
        ("Too short here.", "N2 summary is 15 characters"),
        ("First sentence is here. And a second one.", "N2 summary must be exactly one sentence"),
        ("A synthetic bike whose snapshot is kept for the merge.", "P1 summary"),
    ],
)
def test_n2_and_p1_refuse_a_bad_summary(
    repo: Path, capsys: pytest.CaptureFixture[str], summary: str, fragment: str
) -> None:
    change_meta(repo, lambda doc: doc.update(summary=summary))
    assert fragment in violations(repo, capsys)


def test_n3_refuses_a_long_category(repo: Path, capsys: pytest.CaptureFixture[str]) -> None:
    change_meta(repo, lambda doc: doc.update(category="C" * 41))
    assert "N3 category is 41 characters" in violations(repo, capsys)


def test_n4_refuses_a_revision_before_the_research(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    change_meta(repo, lambda doc: doc.update(revised_at="2026-01-01T00:00:00Z"))
    assert "N4 revised_at is earlier than researched_at" in violations(repo, capsys)


def test_n7_refuses_a_long_journey_title(repo: Path, capsys: pytest.CaptureFixture[str]) -> None:
    change_meta(repo, lambda doc: doc["journey"].update(explode_title="T" * 61))
    assert "N7 journey.explode_title is 61 characters" in violations(repo, capsys)


def test_n5_refuses_a_lead_that_names_no_claim(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    change_meta(repo, lambda doc: doc["nodes"].update(frame={"lead_claim_ids": ["no-such"]}))
    assert "N5 node frame leads with unknown claim no-such" in violations(repo, capsys)


def test_n5_refuses_a_lead_about_a_node_outside_the_supply_chain(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    # base-claim is about the bike, which is downstream of the frame, so it is not upstream.
    change_meta(repo, lambda doc: doc["nodes"].update(frame={"lead_claim_ids": ["base-claim"]}))
    assert "N5 lead claim base-claim is about bike" in violations(repo, capsys)


def _name_maker_claim(doc: dict[str, Any], relationship: str) -> None:
    """Attach c-maker to the maker's edge into the frame, or add a context edge that names it."""
    edges = doc["edges"]
    if relationship == "makes":
        next(e for e in edges if e["id"] == "e-maker-frame")["claim_ids"].append("c-maker")
    else:
        edges.append(
            {
                "id": "ctx-maker",
                "source": "maker",
                "target": "frame",
                "relationship": relationship,
                "claim_ids": ["c-maker"],
            }
        )


def test_n5_accepts_a_lead_about_an_upstream_maker(repo: Path) -> None:
    """A lead about an upstream maker is attached to the supply edge that links it to the part."""
    change_meta(repo, lambda doc: doc["nodes"].update(frame={"lead_claim_ids": ["c-maker"]}))
    edit(
        repo / "research" / PRODUCT / "findings" / "frame.json",
        lambda doc: _name_maker_claim(doc, "makes"),
    )
    assert run(repo) == 0


def test_n5_refuses_an_upstream_lead_that_only_a_context_edge_names(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    change_meta(repo, lambda doc: doc["nodes"].update(frame={"lead_claim_ids": ["c-maker"]}))
    edit(
        repo / "research" / PRODUCT / "findings" / "frame.json",
        lambda doc: _name_maker_claim(doc, "listed_context"),
    )
    with pytest.raises(SystemExit, match="integrity failure"):
        run(repo)
    assert "is named by no supply edge, process or chapter of its chain" in (
        capsys.readouterr().out
    )


def test_n5_refuses_more_than_three_leads(repo: Path, capsys: pytest.CaptureFixture[str]) -> None:
    leads = ["c-frame", "c-maker", "c-alloy", "base-claim"]
    change_meta(repo, lambda doc: doc["nodes"].update(frame={"lead_claim_ids": leads}))
    assert "N5 node frame has 4 lead claims; at most 3" in violations(repo, capsys)


def test_n5_refuses_a_repeated_lead(repo: Path, capsys: pytest.CaptureFixture[str]) -> None:
    change_meta(
        repo,
        lambda doc: doc["nodes"].update(frame={"lead_claim_ids": ["c-frame", "c-frame"]}),
    )
    assert "N5 node frame repeats a lead claim" in violations(repo, capsys)


def test_n5_refuses_a_lead_whose_claim_is_unknown(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    doc = findings_document()
    doc["claims"].append(
        {
            "id": "c-unknown",
            "subject_id": "frame",
            "predicate": "plant",
            "value": "not established",
            "statement": "Unverified: which plant made the frame is not established.",
            "status": "unknown",
            "scope": "published_build",
            "tier": "cited",
            "citations": [
                {
                    "source_id": "src-maker",
                    "snapshot_id": "snap-maker",
                    "locator": "product range",
                    "quote": "Maker A builds the frame range",
                }
            ],
            "premise_claim_ids": [],
            "conflicts_with": [],
        }
    )
    write_json(repo / "research" / PRODUCT / "findings" / "frame.json", doc)
    change_meta(repo, lambda meta: meta["nodes"].update(frame={"lead_claim_ids": ["c-unknown"]}))
    assert "N5 lead claim c-unknown has status unknown" in violations(repo, capsys)


def test_n5_refuses_a_meta_entry_for_a_node_the_bundle_does_not_hold(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    change_meta(repo, lambda doc: doc["nodes"].update(ghost={"lead_claim_ids": ["c-frame"]}))
    assert "N5 meta names node ghost, which the bundle does not hold" in violations(repo, capsys)


def test_n6_refuses_a_hero_without_a_lead(repo: Path, capsys: pytest.CaptureFixture[str]) -> None:
    change_meta(repo, lambda doc: doc.update(nodes={}))
    assert "N6 hero node frame has no lead claim" in violations(repo, capsys)


def test_the_violation_report_names_meta_json_as_its_origin(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    change_meta(repo, lambda doc: doc.update(category="C" * 41))
    out = violations(repo, capsys)
    assert f"[research/{PRODUCT}/meta.json] N3" in out


# ---- N8: a count of sites in the summary is the count the bundle gives one traced part -----------


def sites_bundle() -> dict[str, Any]:
    """One traced part, its maker, two plants it operates, and two links that are not sites."""
    nodes = [
        {"id": "part", "kind": "component", "chain_tier": 1, "label": "Part", "claim_ids": []},
        {"id": "maker", "kind": "actor", "chain_tier": 2, "label": "Maker", "claim_ids": []},
        {"id": "plant-a", "kind": "facility", "chain_tier": 2, "label": "A", "claim_ids": []},
        {"id": "plant-b", "kind": "facility", "chain_tier": 2, "label": "B", "claim_ids": []},
        {"id": "plant-c", "kind": "facility", "chain_tier": 2, "label": "C", "claim_ids": []},
        {"id": "listed", "kind": "facility", "chain_tier": 2, "label": "L", "claim_ids": []},
    ]

    def edge(source: str, target: str, relationship: str) -> dict[str, Any]:
        return {
            "id": f"{source}-{relationship}-{target}",
            "source": source,
            "target": target,
            "relationship": relationship,
            "claim_ids": [],
        }

    edges = [
        edge("maker", "part", "makes"),
        edge("plant-a", "maker", "operates_site"),
        edge("plant-b", "maker", "operates_site"),
        edge("plant-c", "maker", "operates_site"),
        edge("listed", "maker", "site_listing_context"),
    ]
    # plant-c is named as a supplier in its own right, so it is not a candidate site of the part.
    edges.append(edge("plant-c", "part", "supplies"))
    return {
        "hero_node_ids": ["part"],
        "summary": "",
        "nodes": nodes,
        "edges": edges,
    }


def facts(part: str, count: int) -> dict[str, Any]:
    return {"candidate_sites": {"part": part, "count": count}}


def test_the_candidate_sites_of_a_part_are_counted_as_the_web_app_counts_them() -> None:
    assert merge.candidate_sites_of(sites_bundle(), "part") == {"plant-a", "plant-b"}


@pytest.mark.parametrize(
    ("text", "numbers"),
    [
        ("Five Shimano sites are on record.", [5]),
        ("lists 7 component sites", [7]),
        ("One candidate site is on record.", [1]),
        ("twenty-one sites and fifty-nine sites", [21, 59]),
        ("a 2022 filing lists the parts", []),
        ("sites are on record", []),
    ],
)
def test_the_summary_counts_of_sites_are_read_from_words_and_digits(
    text: str, numbers: list[int]
) -> None:
    assert merge.site_mentions(text) == numbers


def test_a_summary_count_that_matches_its_part_passes() -> None:
    summary = "A bike: two sites are on record for its part's maker."
    assert merge.summary_site_problems(sites_bundle(), facts("part", 2), summary) == []
    assert merge.summary_site_problems(sites_bundle(), facts("part", 2), "A bike: 2 sites.") == []


def test_a_summary_count_the_page_does_not_show_is_refused() -> None:
    summary = "A bike: seven component sites are on record for its part's maker."
    problems = merge.summary_site_problems(sites_bundle(), facts("part", 2), summary)
    assert problems == ["N8 summary states 7 sites; summary_facts counts 2 for part"]


def test_summary_facts_that_disagree_with_the_bundle_are_refused() -> None:
    summary = "A bike: three sites are on record."
    problems = merge.summary_site_problems(sites_bundle(), facts("part", 3), summary)
    assert problems == ["N8 summary_facts gives 3 candidate sites for part; the bundle has 2"]


def test_a_count_of_sites_needs_summary_facts_naming_its_part() -> None:
    problems = merge.summary_site_problems(sites_bundle(), None, "A bike: two sites are on record.")
    assert problems == [
        "N8 summary states a count of sites, but meta.json names no part for it in "
        "summary_facts.candidate_sites"
    ]
    assert merge.summary_site_problems(sites_bundle(), None, "A bike with no count.") == []


def test_summary_facts_must_name_a_traced_part() -> None:
    problems = merge.summary_site_problems(
        sites_bundle(), facts("maker", 2), "A bike: two sites are on record."
    )
    assert problems == ["N8 summary_facts names maker, which is not a traced part"]


def test_summary_facts_must_be_stated_by_the_summary() -> None:
    problems = merge.summary_site_problems(sites_bundle(), facts("part", 2), "A bike.")
    assert problems == ["N8 summary_facts gives a count of sites the summary does not state"]


def test_the_merge_refuses_a_summary_whose_count_the_bundle_does_not_give(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    change_meta(
        repo,
        lambda doc: doc.update(
            summary="A synthetic bike with two sites on record for its frame, in one sentence.",
            summary_facts=facts("frame", 2),
        ),
    )
    out = violations(repo, capsys)
    assert (
        f"[research/{PRODUCT}/meta.json] N8 summary_facts gives 2 candidate sites for frame" in out
    )


def test_the_merge_accepts_a_study_without_summary_facts_when_the_summary_states_no_count(
    repo: Path,
) -> None:
    assert run(repo) == 0
