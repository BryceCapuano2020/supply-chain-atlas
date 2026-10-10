"""Passing and failing cases for R17 (text, quotes, URLs), R18 (exact keys), numbers, ids,
timestamps and premise cycles."""

from __future__ import annotations

import time
import unicodedata
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from scv_validator import strict_json_loads, validate_bundle
from tests.support import attach, claim, codes, node, place, sha, valid_bundle

NOW = datetime(2026, 10, 10, 12, 0, tzinfo=UTC)


def assert_ok(bundle: dict[str, Any], now: datetime = NOW) -> None:
    report = validate_bundle(bundle, now=now)
    assert report["ok"], report["findings"]


def set_content(bundle: dict[str, Any], content: str, quote: str | None = None) -> None:
    """Replace the only snapshot's content (keeping its hash honest) and optionally the quote."""
    bundle["snapshots"][0]["content"] = content
    bundle["snapshots"][0]["sha256"] = sha(content)
    if quote is not None:
        bundle["claims"][0]["citations"][0]["quote"] = quote


# R17a: a quote needs at least four non-whitespace characters.


@pytest.mark.parametrize("quote", ["T-700", "SX12", "Demo"])
def test_r17a_passes_for_short_real_quotes(quote: str) -> None:
    bundle = valid_bundle()
    set_content(bundle, f"Groupset: Shimano {quote}", quote=quote)
    assert_ok(bundle)


@pytest.mark.parametrize("quote", ["e", "ab", " a ", "   ", "\t\n", " x"])
def test_r17a_fails_for_quotes_with_fewer_than_four_visible_characters(quote: str) -> None:
    bundle = valid_bundle()
    set_content(bundle, f"Frame {quote} listed", quote=quote)
    assert "quote_too_short" in codes(bundle)


def test_r17a_counts_characters_after_nfc_normalisation() -> None:
    bundle = valid_bundle()
    decomposed = unicodedata.normalize("NFD", "Café")
    set_content(bundle, "Café", quote=decomposed)
    assert "quote_too_short" not in codes(bundle)


# R17b: required text must hold a letter or digit.


def test_r17b_fails_for_zero_width_statement() -> None:
    bundle = valid_bundle()
    bundle["claims"][0]["statement"] = "​​"
    assert "text_not_meaningful" in codes(bundle)


def test_r17b_fails_for_zero_width_snapshot_content() -> None:
    bundle = valid_bundle()
    set_content(bundle, "​​​​", quote="​​​​")
    assert "text_not_meaningful" in codes(bundle)


def test_r17b_fails_for_whitespace_only_summary_and_description() -> None:
    bundle = valid_bundle()
    bundle["gaps"] = [{"id": "g", "title": " ", "description": "  ", "node_ids": ["frame"]}]
    bundle["places"] = [place("origin-a", "US")]
    bundle["places"][0]["label"] = "​"
    found = codes(bundle)
    assert "text_not_meaningful" in found


def test_r17b_passes_for_text_with_letters_or_digits() -> None:
    bundle = valid_bundle()
    bundle["claims"][0]["statement"] = "1 frame."
    assert_ok(bundle)


def test_r17b_passes_for_non_latin_letters() -> None:
    bundle = valid_bundle()
    bundle["claims"][0]["statement"] = "车架 frame"
    assert_ok(bundle)


# R17c: URLs have no whitespace, control characters or userinfo, and have a host.


@pytest.mark.parametrize(
    "url",
    [
        "https://example.test/a b",
        "https://example.test/​page",
        "https://example.test/\x07bell",
        "https://example.test/\tpage",
        "https://user:secret@example.test/page",
        "https://user@example.test/page",
        "https://:443/page",
        "https:///page",
        "ftp://example.test/page",
        "https://example.test:99999/page",
        " https://example.test/page",
    ],
)
def test_r17c_fails_for_url_that_is_not_a_clean_http_url(url: str) -> None:
    bundle = valid_bundle()
    bundle["sources"][0]["url"] = url
    bundle["snapshots"][0]["original_url"] = url
    assert "source_url" in codes(bundle)


def test_r17c_passes_for_clean_https_url_with_query() -> None:
    assert_ok(valid_bundle())


# Numbers: NaN and infinity are rejected at load, wherever they sit.


def test_non_finite_number_is_reported_at_its_path() -> None:
    bundle = valid_bundle()
    bundle["illustration"]["parts"][0]["explode"]["dx"] = float("inf")
    found = validate_bundle(bundle, now=NOW)["findings"]
    paths = [f["path"] for f in found if f["code"] == "non_finite_number"]
    assert paths == ["$.illustration.parts[0].explode.dx"]


def test_numbers_overflowed_by_json_parsing_are_non_finite() -> None:
    bundle = strict_json_loads(
        '{"schema_version": "2.0", "illustration": {"parts": [{"explode": {"dx": 1e400}}]}}'
    )
    assert "non_finite_number" in codes(bundle)


def test_nan_coordinate_is_a_coordinate_finding() -> None:
    bundle = valid_bundle()
    bundle["places"] = [place("origin-a", "US")]
    bundle["places"][0]["lat"] = float("nan")
    assert "place_coordinate" in codes(bundle)


def test_finite_coordinates_at_the_limits_are_accepted() -> None:
    bundle = valid_bundle()
    bundle["places"] = [place("origin-a", "US", node_ids=["frame"])]
    bundle["places"][0].update(lat=90, lon=-180)
    assert "place_coordinate" not in codes(bundle)


# IDs that differ only by case are duplicates.


def test_ids_differing_only_by_case_are_duplicates() -> None:
    bundle = valid_bundle()
    bundle["nodes"].append(node("Frame", "component", 1))
    assert "duplicate_id_case" in codes(bundle)


def test_distinct_ids_are_not_case_duplicates() -> None:
    bundle = valid_bundle()
    bundle["nodes"].append(node("frame-2", "component", 1))
    assert "duplicate_id_case" not in codes(bundle)


def test_exact_duplicate_ids_stay_duplicate_id() -> None:
    bundle = valid_bundle()
    bundle["nodes"].append(node("frame", "component", 1))
    found = codes(bundle)
    assert "duplicate_id" in found
    assert "duplicate_id_case" not in found


# Timestamps: nothing is later than the validation moment plus one day.


def test_retrieval_a_day_ahead_is_allowed() -> None:
    bundle = valid_bundle()
    bundle["sources"][0]["retrieved_at"] = (NOW + timedelta(hours=23)).isoformat()
    assert_ok(bundle)


def test_retrieval_two_days_ahead_is_a_future_timestamp() -> None:
    bundle = valid_bundle()
    bundle["sources"][0]["retrieved_at"] = (NOW + timedelta(days=2)).isoformat()
    assert "timestamp_in_future" in codes_at(bundle, NOW)


def test_researched_at_in_the_future_is_reported() -> None:
    bundle = valid_bundle()
    bundle["researched_at"] = (NOW + timedelta(days=3)).isoformat()
    assert "timestamp_in_future" in codes_at(bundle, NOW)


def test_snapshot_capture_time_in_the_future_is_reported() -> None:
    bundle = valid_bundle()
    bundle["snapshots"][0]["retrieved_at"] = "2099-01-01T00:00:00Z"
    assert "timestamp_in_future" in codes_at(bundle, NOW)


def test_the_moment_of_validation_is_injectable() -> None:
    # The fixture stamp is 2026-10-10T03:00Z. A moment 26 hours earlier makes it too far ahead.
    bundle = valid_bundle()
    assert "timestamp_in_future" not in codes_at(bundle, datetime(2026, 10, 10, 4, tzinfo=UTC))
    assert "timestamp_in_future" in codes_at(bundle, datetime(2026, 10, 9, 2, tzinfo=UTC))


def codes_at(bundle: dict[str, Any], now: datetime) -> set[str]:
    return {finding["code"] for finding in validate_bundle(bundle, now=now)["findings"]}


# R18: every entity holds exactly the keys the contract names.


def test_r18_passes_with_the_two_optional_keys() -> None:
    bundle = valid_bundle()
    bundle["nodes"][1]["hotspot"] = {"x": 10, "y": 20}
    bundle["places"] = [place("origin-a", "US", node_ids=["frame"])]
    bundle["places"][0]["coordinate_note"] = "Approximate city centre."
    assert_ok(bundle)


@pytest.mark.parametrize(
    ("where", "path"),
    [
        ("top", ("extra",)),
        ("source", ("sources", 0, "archive")),
        ("snapshot", ("snapshots", 0, "encoding")),
        ("node", ("nodes", 1, "color")),
        ("hotspot", ("nodes", 1, "hotspot", "z")),
        ("claim", ("claims", 0, "note")),
        ("citation", ("claims", 0, "citations", 0, "page")),
        ("illustration", ("illustration", "scale")),
        ("part", ("illustration", "parts", 0, "layer")),
        ("explode", ("illustration", "parts", 0, "explode", "dz")),
    ],
    ids=lambda value: value if isinstance(value, str) else "",
)
def test_r18_fails_for_an_unknown_key(where: str, path: tuple[object, ...]) -> None:
    bundle = valid_bundle()
    target: Any = bundle
    for part in path[:-1]:
        target = target[part]
    target[path[-1]] = "x"
    assert "unknown_field" in codes(bundle)


def test_r18_fails_for_each_collection_entity() -> None:
    bundle = valid_bundle()
    bundle["edges"][0]["weight"] = 1
    bundle["places"] = [place("origin-a", "US", node_ids=["frame"])]
    bundle["places"][0]["altitude"] = 10
    bundle["processes"] = [
        {
            "id": "step",
            "node_id": "frame",
            "order": 1,
            "title": "T",
            "summary": "S",
            "place_id": None,
            "claim_ids": ["frame-material"],
            "owner": "x",
        }
    ]
    bundle["routes"] = [
        {
            "id": "leg",
            "from_place_id": "origin-a",
            "to_place_id": "origin-a",
            "mode": "sea",
            "node_ids": ["frame"],
            "claim_ids": ["frame-material"],
            "tier": "cited",
            "speed": 1,
        }
    ]
    bundle["chapters"] = [{"id": "c", "title": "T", "node_ids": [], "claim_ids": [], "x": 1}]
    bundle["gaps"] = [
        {"id": "g", "title": "T", "description": "D", "node_ids": ["frame"], "claim_ids": []}
    ]
    bundle["snapshots"][0]["archive"] = True
    found = [f["path"] for f in validate_bundle(bundle, now=NOW)["findings"]]
    for needle in (
        "edges[0].weight",
        "places[0].altitude",
        "processes[0].owner",
        "routes[0].speed",
        "chapters[0].x",
        "gaps[0].claim_ids",
        "snapshots[0].archive",
    ):
        assert any(path.endswith(needle) for path in found), needle


def test_r18_gap_claim_ids_is_not_a_contract_key() -> None:
    bundle = valid_bundle()
    bundle["gaps"] = [
        {"id": "g", "title": "T", "description": "D", "node_ids": ["frame"], "claim_ids": []}
    ]
    assert "unknown_field" in codes(bundle)


# Premise cycles: one finding per strongly connected component.


def test_premise_cycle_is_reported_once_per_component() -> None:
    bundle = valid_bundle()
    length = 4
    for index in range(length):
        record = claim(f"ring-{index}", "frame", status="inferred")
        record["premise_claim_ids"] = [f"ring-{(index + 1) % length}"]
        attach(bundle, record)
    cycles = [f for f in validate_bundle(bundle)["findings"] if f["code"] == "premise_cycle"]
    assert len(cycles) == 1
    assert cycles[0]["path"] == "$.claims[1]"


def test_clique_of_two_hundred_premised_claims_is_one_finding_and_fast() -> None:
    bundle = valid_bundle()
    ids = [f"clique-{index}" for index in range(200)]
    for cid in ids:
        record = claim(cid, "frame", status="inferred")
        record["premise_claim_ids"] = [other for other in ids if other != cid]
        attach(bundle, record)
    started = time.perf_counter()
    cycles = [f for f in validate_bundle(bundle)["findings"] if f["code"] == "premise_cycle"]
    elapsed = time.perf_counter() - started
    assert len(cycles) == 1
    assert elapsed < 10.0


def test_premise_cycle_message_names_a_real_cycle() -> None:
    bundle = valid_bundle()
    first = claim("loop-a", "frame", status="inferred")
    second = claim("loop-b", "frame", status="inferred")
    first["premise_claim_ids"] = ["loop-b"]
    second["premise_claim_ids"] = ["loop-a"]
    attach(bundle, first)
    attach(bundle, second)
    (finding,) = [f for f in validate_bundle(bundle)["findings"] if f["code"] == "premise_cycle"]
    assert finding["message"].endswith("loop-a -> loop-b -> loop-a.")
    assert finding["path"] == "$.claims[1]"


def test_timestamp_without_a_timezone_is_invalid_not_future() -> None:
    bundle = valid_bundle()
    bundle["sources"][0]["retrieved_at"] = "2026-10-10T03:00:00"
    found = codes_at(bundle, NOW)
    assert "invalid_timestamp" in found
    assert "timestamp_in_future" not in found
