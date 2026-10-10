"""The gate must report malformed input as findings and never raise."""

from __future__ import annotations

import copy
from collections.abc import Iterator
from typing import Any

import pytest

from scv_validator import validate_bundle
from tests.support import attach, claim, codes, valid_bundle

JUNK: list[object] = [
    None,
    True,
    0,
    -1.5,
    "",
    "x",
    [],
    {},
    [None],
    {"unexpected": 1},
    float("nan"),
    float("inf"),
    10**5000,
]


def _paths(value: Any, prefix: tuple[str | int, ...] = ()) -> Iterator[tuple[str | int, ...]]:
    yield prefix
    if isinstance(value, dict):
        for key, child in value.items():
            yield from _paths(child, (*prefix, key))
    elif isinstance(value, list):
        for index, child in enumerate(value):
            yield from _paths(child, (*prefix, index))


def _set_at(root: Any, path: tuple[str | int, ...], value: object) -> None:
    target = root
    for part in path[:-1]:
        target = target[part]
    target[path[-1]] = value


def _delete_at(root: Any, path: tuple[str | int, ...]) -> None:
    target = root
    for part in path[:-1]:
        target = target[part]
    del target[path[-1]]


@pytest.mark.parametrize("value", [None, [], "bundle", 3, True, 2.5, [valid_bundle()]])
def test_non_object_bundle_is_one_finding(value: object) -> None:
    report = validate_bundle(value)
    assert not report["ok"]
    assert [finding["code"] for finding in report["findings"]] == ["bundle_type"]
    assert report["checked_claims"] == 0
    assert report["checked_snapshots"] == 0
    assert len(report["bundle_sha256"]) == 64


@pytest.mark.parametrize("key", list(valid_bundle().keys()))
def test_missing_top_level_key_is_a_finding(key: str) -> None:
    bundle = valid_bundle()
    del bundle[key]
    report = validate_bundle(bundle)
    assert not report["ok"]
    assert report["findings"]


@pytest.mark.parametrize(
    "key",
    [
        "sources",
        "snapshots",
        "nodes",
        "claims",
        "edges",
        "places",
        "processes",
        "routes",
        "chapters",
        "gaps",
    ],
)
def test_null_where_a_list_is_expected_is_a_finding(key: str) -> None:
    bundle = valid_bundle()
    bundle[key] = None
    assert "required_array" in codes(bundle)


@pytest.mark.parametrize("key", ["premise_claim_ids", "conflicts_with", "citations"])
def test_null_in_claim_reference_arrays_is_a_finding(key: str) -> None:
    bundle = valid_bundle()
    bundle["claims"][0][key] = None
    assert not validate_bundle(bundle)["ok"]


def test_null_node_and_edge_claim_lists_are_findings() -> None:
    bundle = valid_bundle()
    bundle["nodes"][1]["claim_ids"] = None
    bundle["edges"][0]["claim_ids"] = None
    assert {"node_claims", "edge_claims"} <= codes(bundle)


def test_missing_nested_keys_are_findings_not_errors() -> None:
    bundle = valid_bundle()
    del bundle["claims"][0]["citations"]
    del bundle["nodes"][1]["claim_ids"]
    del bundle["sources"][0]["url"]
    report = validate_bundle(bundle)
    assert {"citations_array", "node_claims", "snapshot_url_mismatch"} <= codes(bundle)
    assert not report["ok"]


def test_every_leaf_replaced_by_junk_never_raises() -> None:
    base = valid_bundle()
    checked = 0
    for path in _paths(base):
        if not path:
            continue
        for junk in JUNK:
            bundle = copy.deepcopy(base)
            _set_at(bundle, path, copy.deepcopy(junk))
            report = validate_bundle(bundle)
            assert isinstance(report["findings"], list)
            checked += 1
    assert checked > 500


def test_every_key_deleted_never_raises() -> None:
    base = valid_bundle()
    for path in _paths(base):
        if not path:
            continue
        bundle = copy.deepcopy(base)
        _delete_at(bundle, path)
        assert isinstance(validate_bundle(bundle)["findings"], list)


def test_non_object_entries_in_lists_are_findings() -> None:
    bundle = valid_bundle()
    bundle["nodes"].append("bike")
    bundle["claims"].append(None)
    bundle["edges"].append([])
    bundle["snapshots"].append(3)
    assert {"entity_type"} <= codes(bundle)


def test_duplicate_ids_are_reported_once_per_extra_entry() -> None:
    bundle = valid_bundle()
    bundle["nodes"].append(copy.deepcopy(bundle["nodes"][0]))
    assert "duplicate_id" in codes(bundle)


def test_lone_surrogate_in_snapshot_is_a_finding_not_a_crash() -> None:
    bundle = valid_bundle()
    bundle["snapshots"][0]["content"] = "\ud800 broken"
    found = codes(bundle)
    assert "snapshot_content" in found
    assert "non_json_value" in found


def test_huge_integer_and_nan_are_findings_not_crashes() -> None:
    bundle = valid_bundle()
    bundle["nodes"][1]["chain_tier"] = 10**5000
    bundle["places"] = [
        {
            "id": "far",
            "label": "Far",
            "lat": float("nan"),
            "lon": 10**5000,
            "country": "US",
            "precision": "city",
            "role": "x",
            "claim_ids": [],
            "node_ids": [],
        }
    ]
    report = validate_bundle(bundle)
    assert "non_json_value" in {finding["code"] for finding in report["findings"]}
    assert "place_coordinate" in {finding["code"] for finding in report["findings"]}


def test_deeply_nested_value_does_not_crash(monkeypatch: pytest.MonkeyPatch) -> None:
    nested: Any = []
    for _ in range(5000):
        nested = [nested]
    bundle = valid_bundle()
    bundle["claims"][0]["extra"] = nested
    assert isinstance(validate_bundle(bundle)["findings"], list)

    def overflow(value: object) -> str:
        raise RecursionError("simulated")

    monkeypatch.setattr("scv_validator.validate.canonical_sha256", overflow)
    assert "non_json_value" in codes(bundle)


def test_gap_references_are_checked() -> None:
    bundle = valid_bundle()
    bundle["gaps"] = [
        {"id": "frame-plant", "title": "Plant", "description": "Unknown.", "node_ids": ["ghost"]}
    ]
    assert "missing_reference" in codes(bundle)
    bundle["gaps"] = [
        {"id": "frame-plant", "title": "Plant", "description": "Unknown.", "node_ids": "frame"}
    ]
    assert "reference_array" in codes(bundle)
    bundle["gaps"] = [
        {
            "id": "frame-plant",
            "title": "Plant",
            "description": "Unknown.",
            "node_ids": ["frame"],
            "claim_ids": ["ghost"],
        }
    ]
    # Gaps hold node_ids only (contract); a claim_ids key is an unknown field (R18).
    assert "unknown_field" in codes(bundle)


def test_manufacturer_and_anecdote_statuses_need_their_own_source_kinds() -> None:
    bundle = valid_bundle()
    bundle["claims"][0]["status"] = "manufacturer_claim"
    assert "manufacturer_status_source" in codes(bundle)
    bundle["claims"][0]["status"] = "anecdotal"
    assert "anecdote_status_source" in codes(bundle)


def test_premise_on_unknown_claim_is_a_finding() -> None:
    bundle = valid_bundle()
    bundle["claims"][0].update(status="inferred", premise_claim_ids=["ghost-claim"])
    assert "missing_reference" in codes(bundle)


def test_malformed_url_is_a_finding_not_a_crash() -> None:
    bundle = valid_bundle()
    bundle["sources"][0]["url"] = "http://[::1"
    assert "source_url" in codes(bundle)


def test_route_tier_is_not_judged_when_its_claims_do_not_resolve() -> None:
    bundle = valid_bundle()
    bundle["places"] = [
        {
            "id": "origin-a",
            "label": "A",
            "lat": 1,
            "lon": 1,
            "country": "US",
            "precision": "city",
            "role": "x",
            "claim_ids": [],
            "node_ids": [],
        },
        {
            "id": "origin-b",
            "label": "B",
            "lat": 2,
            "lon": 2,
            "country": "CN",
            "precision": "city",
            "role": "x",
            "claim_ids": [],
            "node_ids": [],
        },
    ]
    bundle["routes"] = [
        {
            "id": "leg",
            "from_place_id": "origin-a",
            "to_place_id": "origin-b",
            "mode": "sea",
            "node_ids": ["frame"],
            "claim_ids": ["ghost"],
            "tier": "probable",
        },
        {
            "id": "leg-2",
            "from_place_id": "origin-a",
            "to_place_id": "origin-b",
            "mode": "sea",
            "node_ids": ["frame"],
            "claim_ids": ["frame-material"],
            "tier": "cited",
        },
    ]
    bundle["claims"][0]["tier"] = "maybe"
    found = codes(bundle)
    assert "route_tier_mismatch" not in found
    assert "claim_tier" in found


def test_long_premise_cycle_is_found_without_recursion() -> None:
    bundle = valid_bundle()
    length = 3000
    for index in range(length):
        record = claim(f"chain-{index}", "frame", status="inferred")
        record["premise_claim_ids"] = [f"chain-{(index + 1) % length}"]
        attach(bundle, record)
    assert "premise_cycle" in codes(bundle)


def test_long_premise_chain_without_cycle_is_clean() -> None:
    bundle = valid_bundle()
    length = 3000
    for index in range(length):
        record = claim(f"chain-{index}", "frame", status="inferred")
        record["premise_claim_ids"] = [f"chain-{index + 1}"] if index + 1 < length else []
        attach(bundle, record)
    assert "premise_cycle" not in codes(bundle)


def test_self_premise_and_two_cycle_are_both_reported() -> None:
    bundle = valid_bundle()
    first = claim("loop-a", "frame", status="inferred")
    second = claim("loop-b", "frame", status="inferred")
    first["premise_claim_ids"] = ["loop-a"]
    second["premise_claim_ids"] = ["loop-a", "loop-b"]
    attach(bundle, first)
    attach(bundle, second)
    messages = [
        f["message"] for f in validate_bundle(bundle)["findings"] if f["code"] == "premise_cycle"
    ]
    assert any("loop-a -> loop-a" in message for message in messages)
    assert any("loop-b -> loop-b" in message for message in messages)
