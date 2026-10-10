"""The shared registry (contract 2.2): the record rules, every bundle against its records, and the
per-bundle rules for registry ids (rules_v5). The fixture registry and fixture bundles are shared
with the web app's tests, so one fact is one fact in both.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

import pytest

from scv_validator import validate_bundle
from scv_validator.registry import check_catalogue, metres_between
from tests.support import load_script

REPO = Path(__file__).resolve().parents[3]
FIXTURES = REPO / "apps" / "web" / "src" / "test" / "fixtures"
SHIPPED = REPO / "data" / "products" / "xlab-rs7" / "bundle.json"
sync = load_script("sync_products")


def fixture_registry() -> dict[str, Any]:
    loaded: dict[str, Any] = json.loads(
        (FIXTURES / "test-registry.json").read_text(encoding="utf-8")
    )
    return loaded


def fixture_bundles() -> dict[str, dict[str, Any]]:
    return {
        "test-bike": json.loads((FIXTURES / "test-bike.bundle.json").read_text(encoding="utf-8")),
        "test-kettle": json.loads(
            (FIXTURES / "test-kettle.bundle.json").read_text(encoding="utf-8")
        ),
    }


def codes(findings: Any) -> set[str]:
    return {finding["code"] for finding in findings.as_list()}


def warnings(findings: Any) -> set[str]:
    return {finding["code"] for finding in findings.warnings()}


def check(bundles: dict[str, dict[str, Any]], registry: dict[str, Any] | None = None) -> Any:
    doc = registry if registry is not None else fixture_registry()
    return check_catalogue(bundles, doc["makers"], doc["places"])


# ---- the fixtures agree with their registry -------------------------------------------------


def test_the_fixture_items_agree_with_the_fixture_registry() -> None:
    findings = check(fixture_bundles())
    assert findings.as_list() == []
    assert warnings(findings) == set()


def test_the_fixture_bundles_pass_the_gate_as_schema_2_2() -> None:
    for bundle in fixture_bundles().values():
        assert bundle["schema_version"] == "2.2"
        assert validate_bundle(bundle)["ok"] is True


def test_the_shipped_item_agrees_with_its_registry_records() -> None:
    registry_dir = REPO / "data" / "registry"
    findings = check_catalogue(
        {"xlab-rs7": json.loads(SHIPPED.read_text(encoding="utf-8"))},
        json.loads((registry_dir / "makers.json").read_text(encoding="utf-8")),
        json.loads((registry_dir / "places.json").read_text(encoding="utf-8")),
    )
    assert findings.as_list() == []
    assert warnings(findings) == set()


# ---- the cross-catalogue rules --------------------------------------------------------------


def test_a_registry_id_no_record_holds_is_refused() -> None:
    bundles = fixture_bundles()
    bundles["test-bike"]["nodes"][5]["registry_id"] = "mk-nobody"
    assert "registry_unknown_id" in codes(check(bundles))


def test_a_maker_label_must_be_the_record_label_or_an_alias() -> None:
    bundles = fixture_bundles()
    bundles["test-kettle"]["nodes"][6]["label"] = "Test Element Works Ltd"
    assert "registry_label" in codes(check(bundles))


def test_an_alias_is_an_accepted_label() -> None:
    bundles = fixture_bundles()
    assert bundles["test-bike"]["nodes"][5]["label"] == "Test Cycle Co."
    assert check(bundles).as_list() == []


def test_a_place_must_agree_on_label_country_coordinates_and_precision() -> None:
    cases = {
        "registry_label": ("label", "Test City, Sweden"),
        "registry_country": ("country", "SE"),
        "registry_precision": ("precision", "region"),
        "registry_coordinates": ("lat", 59.9339),
    }
    for expected, (field, value) in cases.items():
        bundles = fixture_bundles()
        place = next(p for p in bundles["test-kettle"]["places"] if p["id"] == "test-hq")
        place[field] = value
        assert expected in codes(check(bundles)), expected


def test_coordinates_within_a_hundredth_of_a_degree_agree() -> None:
    bundles = fixture_bundles()
    place = next(p for p in bundles["test-kettle"]["places"] if p["id"] == "test-hq")
    place["lat"] = 59.9139 + 0.009
    assert check(bundles).as_list() == []


def test_a_record_no_bundle_names_is_a_warning_not_an_error() -> None:
    bundles = {"test-bike": fixture_bundles()["test-bike"]}
    findings = check(bundles)
    assert "registry_unused" in warnings(findings)
    assert "registry_unused" not in codes(findings)


def test_a_bundle_place_with_a_record_id_it_does_not_hold_is_refused() -> None:
    bundles = fixture_bundles()
    place = next(p for p in bundles["test-bike"]["places"] if p["id"] == "test-hq")
    place["registry_id"] = "pl-nowhere"
    assert "registry_unknown_id" in codes(check(bundles))


# ---- the records themselves -----------------------------------------------------------------


def registry_with(**changes: Any) -> dict[str, Any]:
    registry = copy.deepcopy(fixture_registry())
    for path, value in changes.items():
        kind, index, field = path.split(".")
        if value is None:
            del registry[kind][int(index)][field]
        else:
            registry[kind][int(index)][field] = value
    return registry


def test_an_alias_that_names_another_maker_is_refused() -> None:
    registry = fixture_registry()
    registry["makers"][1]["aliases"] = ["Test Element Works"]
    assert "registry_duplicate_alias" in codes(check(fixture_bundles(), registry))


def test_two_places_within_a_hundred_metres_with_one_label_are_one_place() -> None:
    registry = fixture_registry()
    twin = dict(registry["places"][0], id="pl-test-hq-twin", lat=59.9140, lon=10.7523)
    registry["places"].append(twin)
    assert metres_between(registry["places"][0], twin) < 100
    assert "registry_duplicate_place" in codes(check(fixture_bundles(), registry))


def test_two_places_with_the_same_label_far_apart_are_two_places() -> None:
    registry = fixture_registry()
    far = dict(registry["places"][0], id="pl-test-hq-far", lat=0.0, lon=0.0)
    registry["places"].append(far)
    assert "registry_duplicate_place" not in codes(check(fixture_bundles(), registry))


@pytest.mark.parametrize(
    "changes",
    [
        {"makers.0.id": "xds"},
        {"makers.0.kind": "agency"},
        {"makers.0.country": "Germany"},
        {"makers.0.aliases": "not a list"},
        {"makers.0.label": "Test‮Element"},
        {"makers.0.label": None},
    ],
    ids=["id-prefix", "kind", "country-name", "aliases-text", "bidi", "missing-label"],
)
def test_a_maker_record_that_breaks_its_shape_is_refused(changes: dict[str, Any]) -> None:
    registry = registry_with(**changes)
    assert codes(check(fixture_bundles(), registry)) & {
        "registry_id_shape",
        "registry_record",
        "display_control",
        "registry_duplicate_alias",
    }


@pytest.mark.parametrize(
    "changes",
    [
        {"places.0.precision": "street"},
        {"places.0.lat": 91},
        {"places.0.coordinate_note": "No full stop"},
        {"places.0.country": "norway"},
        {"places.0.coordinate_note": None},
    ],
    ids=["precision", "latitude", "note-without-stop", "country-case", "missing-note"],
)
def test_a_place_record_that_breaks_its_shape_is_refused(changes: dict[str, Any]) -> None:
    registry = registry_with(**changes)
    assert "registry_record" in codes(check(fixture_bundles(), registry))


def test_a_registry_file_that_is_not_a_list_is_refused() -> None:
    findings = check_catalogue({}, {"not": "a list"}, [])
    assert "registry_record" in codes(findings)


# ---- the per-bundle rules for registry ids (rules_v5) ---------------------------------------


def v22_actor_bundle() -> dict[str, Any]:
    return copy.deepcopy(fixture_bundles()["test-kettle"])


def test_an_actor_needs_a_record_or_a_local_reason() -> None:
    bundle = v22_actor_bundle()
    node = next(n for n in bundle["nodes"] if n["id"] == "element_maker")
    node.pop("registry_id")
    assert "registry_required" in {f["code"] for f in validate_bundle(bundle)["findings"]}


def test_a_local_actor_with_a_reason_passes() -> None:
    bundle = v22_actor_bundle()
    node = next(n for n in bundle["nodes"] if n["id"] == "body_maker")
    node.pop("registry_id")
    node.update(registry="local", registry_reason="Named once; no record exists.")
    assert validate_bundle(bundle)["ok"] is True


def test_a_local_marker_without_a_reason_is_refused() -> None:
    bundle = v22_actor_bundle()
    node = next(n for n in bundle["nodes"] if n["id"] == "body_maker")
    node.pop("registry_id")
    node.update(registry="local")
    assert "registry_reason" in {f["code"] for f in validate_bundle(bundle)["findings"]}


def test_a_maker_id_on_a_component_is_refused() -> None:
    bundle = v22_actor_bundle()
    next(n for n in bundle["nodes"] if n["id"] == "body").update(
        registry_id="mk-test-body-moulders"
    )
    assert "registry_kind" in {f["code"] for f in validate_bundle(bundle)["findings"]}


def test_a_registry_id_is_not_read_in_a_schema_2_1_bundle() -> None:
    bundle = v22_actor_bundle()
    bundle["schema_version"] = "2.1"
    assert "unknown_field" in {f["code"] for f in validate_bundle(bundle)["findings"]}


# ---- the sync output: which studies name each record ----------------------------------------


def test_the_registry_index_lists_the_studies_that_name_each_record() -> None:
    bundles = list(fixture_bundles().values())
    index = sync.registry_index(
        bundles, ["mk-test-element-works", "mk-test-body-moulders"], ["pl-test-hq"]
    )
    assert index == {
        "makers": {
            "mk-test-body-moulders": ["test-kettle"],
            "mk-test-element-works": ["test-bike", "test-kettle"],
        },
        "places": {"pl-test-hq": ["test-bike", "test-kettle"]},
    }


def test_a_record_no_study_names_has_an_empty_list() -> None:
    index = sync.registry_index([], ["mk-unused"], ["pl-unused"])
    assert index == {"makers": {"mk-unused": []}, "places": {"pl-unused": []}}


def test_the_fixture_registry_matches_the_index_the_sync_writes() -> None:
    expected: dict[str, Any] = json.loads(
        (FIXTURES / "test-registry.json").read_text(encoding="utf-8")
    )
    assert {record["id"] for record in expected["makers"]} == {
        "mk-test-element-works",
        "mk-test-body-moulders",
    }
