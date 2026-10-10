"""The shared registry of makers and places (contract 2.2), and the checks across the catalogue.

data/registry/makers.json holds one record per maker (a company, a brand or a retailer), and
data/registry/places.json one record per place. A record id is a stable slug: mk- for a maker and
pl- for a place. A bundle names a record by its id, and the record's label, country and coordinates
are the ones every study shows, so two studies cannot disagree about one maker or one place.

The single-bundle gate (validate_bundle) checks only what a bundle says about its own ids. This
module checks the records and every bundle against them. scripts/check_products.py runs it on the
whole catalogue, and scripts/merge_findings.py fills the same values from the same files.

Codes: registry_record (a record has the wrong keys or types), registry_id_shape,
registry_duplicate (two records share an id), registry_duplicate_alias (two makers share a name),
registry_duplicate_place (two places within 100 m share a label), registry_unknown_id,
registry_label, registry_country, registry_coordinates and registry_precision (a bundle
disagrees with its record), and the warning registry_unused (a record no bundle names).
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from typing import Any

from scv_validator.common import has_meaning, is_member
from scv_validator.display import display_problems
from scv_validator.report import Findings
from scv_validator.vocab import (
    COORDINATE_TOLERANCE_DEGREES,
    MAKER_ID_PATTERN,
    MAKER_KINDS,
    PLACE_ID_PATTERN,
    PLACE_MERGE_METRES,
    REGISTRY_ALIASES_MAX,
    REGISTRY_NAME_MAX_CHARS,
    REGISTRY_NOTE_MAX_CHARS,
    REGISTRY_PRECISIONS,
)

MAKER_KEYS = frozenset({"id", "label", "kind", "aliases", "country"})
PLACE_KEYS = frozenset({"id", "label", "lat", "lon", "country", "precision", "coordinate_note"})
COUNTRY = re.compile(r"[A-Z]{2}")
EARTH_RADIUS_METRES = 6_371_000.0


@dataclass
class Registry:
    """The valid records, keyed by id. A record that failed its own checks is left out."""

    makers: dict[str, dict[str, Any]] = field(default_factory=dict)
    places: dict[str, dict[str, Any]] = field(default_factory=dict)


def _is_number(value: object) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _text(findings: Findings, path: str, value: object, limit: int) -> bool:
    """A displayed registry text: plain, meaningful and within its limit."""
    if not isinstance(value, str) or not value:
        findings.add("registry_record", path, "must be a non-empty text.")
        return False
    ok = True
    for code, message in display_problems(value, limit):
        findings.add(code, path, f"Registry text {message}")
        ok = False
    if not has_meaning(value):
        findings.add("registry_record", path, "must hold at least one letter or digit.")
        ok = False
    return ok


def _keys(findings: Findings, path: str, record: dict[str, Any], expected: frozenset[str]) -> bool:
    extra = sorted(set(record) - expected)
    missing = sorted(expected - set(record))
    if extra or missing:
        findings.add(
            "registry_record",
            path,
            f"keys must be exactly {sorted(expected)}; extra {extra}, missing {missing}.",
        )
        return False
    return True


def _country(findings: Findings, path: str, value: object, nullable: bool) -> bool:
    if value is None and nullable:
        return True
    if isinstance(value, str) and COUNTRY.fullmatch(value):
        return True
    suffix = ", or null when no source names one." if nullable else "."
    findings.add(
        "registry_record",
        path,
        f"country must be an ISO 3166-1 alpha-2 code{suffix}",
    )
    return False


def _maker(findings: Findings, index: int, record: object) -> dict[str, Any] | None:
    path = f"makers.json[{index}]"
    if not isinstance(record, dict):
        findings.add("registry_record", path, "a maker record is an object.")
        return None
    if not _keys(findings, path, record, MAKER_KEYS):
        return None
    ok = True
    rid = record["id"]
    if not isinstance(rid, str) or MAKER_ID_PATTERN.fullmatch(rid) is None:
        findings.add("registry_id_shape", f"{path}.id", "a maker id starts with 'mk-'.")
        ok = False
    ok &= _text(findings, f"{path}.label", record["label"], REGISTRY_NAME_MAX_CHARS)
    if not is_member(record["kind"], MAKER_KINDS):
        findings.add("registry_record", f"{path}.kind", "kind is company, brand or retailer.")
        ok = False
    aliases = record["aliases"]
    if not isinstance(aliases, list) or len(aliases) > REGISTRY_ALIASES_MAX:
        findings.add(
            "registry_record",
            f"{path}.aliases",
            f"aliases is a list of at most {REGISTRY_ALIASES_MAX} names.",
        )
        ok = False
    else:
        for j, alias in enumerate(aliases):
            ok &= _text(findings, f"{path}.aliases[{j}]", alias, REGISTRY_NAME_MAX_CHARS)
            if alias == record["label"] or aliases.count(alias) > 1:
                findings.add(
                    "registry_duplicate_alias",
                    f"{path}.aliases[{j}]",
                    "an alias repeats the label or another alias of this record.",
                )
                ok = False
    ok &= _country(findings, f"{path}.country", record["country"], nullable=True)
    return record if ok else None


def _place(findings: Findings, index: int, record: object) -> dict[str, Any] | None:
    path = f"places.json[{index}]"
    if not isinstance(record, dict):
        findings.add("registry_record", path, "a place record is an object.")
        return None
    if not _keys(findings, path, record, PLACE_KEYS):
        return None
    ok = True
    rid = record["id"]
    if not isinstance(rid, str) or PLACE_ID_PATTERN.fullmatch(rid) is None:
        findings.add("registry_id_shape", f"{path}.id", "a place id starts with 'pl-'.")
        ok = False
    ok &= _text(findings, f"{path}.label", record["label"], REGISTRY_NAME_MAX_CHARS)
    lat, lon = record["lat"], record["lon"]
    if not (_is_number(lat) and -90 <= lat <= 90 and _is_number(lon) and -180 <= lon <= 180):
        findings.add("registry_record", f"{path}.lat", "lat and lon are finite coordinates.")
        ok = False
    ok &= _country(findings, f"{path}.country", record["country"], nullable=False)
    if not is_member(record["precision"], REGISTRY_PRECISIONS):
        findings.add(
            "registry_record",
            f"{path}.precision",
            f"precision is one of {sorted(REGISTRY_PRECISIONS)}.",
        )
        ok = False
    note = record["coordinate_note"]
    ok &= _text(findings, f"{path}.coordinate_note", note, REGISTRY_NOTE_MAX_CHARS)
    if isinstance(note, str) and not note.endswith("."):
        findings.add("registry_record", f"{path}.coordinate_note", "ends with a full stop.")
        ok = False
    return record if ok else None


def _fold(text: str) -> str:
    return text.casefold()


def metres_between(a: dict[str, Any], b: dict[str, Any]) -> float:
    """The great-circle distance between two place records, in metres (haversine)."""
    lat1, lat2 = math.radians(a["lat"]), math.radians(b["lat"])
    dlat = lat2 - lat1
    dlon = math.radians(b["lon"] - a["lon"])
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * EARTH_RADIUS_METRES * math.asin(min(1.0, math.sqrt(h)))


def load_registry(makers_doc: object, places_doc: object, findings: Findings) -> Registry:
    """Check the two registry files and return the valid records. Duplicates are reported once."""
    registry = Registry()
    for name, doc, check, target in (
        ("makers.json", makers_doc, _maker, registry.makers),
        ("places.json", places_doc, _place, registry.places),
    ):
        if not isinstance(doc, list):
            findings.add("registry_record", name, "the registry file is a list of records.")
            continue
        for index, record in enumerate(doc):
            valid = check(findings, index, record)
            if valid is None:
                continue
            rid = valid["id"]
            if rid in target:
                findings.add("registry_duplicate", f"{name}[{index}].id", f"{rid} is listed twice.")
                continue
            target[rid] = valid
    _check_names(registry, findings)
    _check_places(registry, findings)
    return registry


def _check_names(registry: Registry, findings: Findings) -> None:
    """A name (a label or an alias) belongs to one maker only, compared without case."""
    owner: dict[str, str] = {}
    for rid in sorted(registry.makers):
        record = registry.makers[rid]
        for name in [record["label"], *record["aliases"]]:
            key = _fold(name)
            if key in owner and owner[key] != rid:
                findings.add(
                    "registry_duplicate_alias",
                    f"makers.json {rid}",
                    f"'{name}' is also the name of {owner[key]}.",
                )
            owner.setdefault(key, rid)
    ids_seen: dict[str, str] = {}
    for rid in [*registry.makers, *registry.places]:
        key = rid.casefold()
        if key in ids_seen and ids_seen[key] != rid:
            findings.add("registry_duplicate", f"registry {rid}", f"{rid} differs only by case.")
        ids_seen.setdefault(key, rid)


def _check_places(registry: Registry, findings: Findings) -> None:
    """Two places within the merge distance that share a label are one place."""
    ids = sorted(registry.places)
    for position, first_id in enumerate(ids):
        first = registry.places[first_id]
        for second_id in ids[position + 1 :]:
            second = registry.places[second_id]
            if _fold(first["label"]) != _fold(second["label"]):
                continue
            if metres_between(first, second) < PLACE_MERGE_METRES:
                findings.add(
                    "registry_duplicate_place",
                    f"places.json {second_id}",
                    f"{second_id} is within {PLACE_MERGE_METRES:g} m of {first_id} and has the "
                    "same label: one place, one record.",
                )


def _check_bundle(
    bundle_id: str,
    bundle: dict[str, Any],
    registry: Registry,
    findings: Findings,
    used: set[str],
) -> None:
    nodes = bundle.get("nodes")
    for i, node in enumerate(nodes if isinstance(nodes, list) else []):
        if not isinstance(node, dict):
            continue
        path = f"{bundle_id}: $.nodes[{i}]"
        maker_id = node.get("registry_id")
        if isinstance(maker_id, str):
            maker = registry.makers.get(maker_id)
            if maker is None:
                findings.add(
                    "registry_unknown_id", f"{path}.registry_id", f"{maker_id} is not listed."
                )
            else:
                used.add(maker_id)
                label = node.get("label")
                if label != maker["label"] and label not in maker["aliases"]:
                    findings.add(
                        "registry_label",
                        f"{path}.label",
                        f"the label must be '{maker['label']}' or one of its aliases.",
                    )
        place_id = node.get("place_registry_id")
        if isinstance(place_id, str):
            if place_id in registry.places:
                used.add(place_id)
            else:
                findings.add(
                    "registry_unknown_id", f"{path}.place_registry_id", f"{place_id} is not listed."
                )
    places = bundle.get("places")
    for i, place in enumerate(places if isinstance(places, list) else []):
        if not isinstance(place, dict) or not isinstance(place.get("registry_id"), str):
            continue
        path = f"{bundle_id}: $.places[{i}]"
        place_id = place["registry_id"]
        record = registry.places.get(place_id)
        if record is None:
            findings.add("registry_unknown_id", f"{path}.registry_id", f"{place_id} is not listed.")
            continue
        used.add(place_id)
        _compare_place(path, place, record, findings)


def _compare_place(
    path: str, place: dict[str, Any], record: dict[str, Any], findings: Findings
) -> None:
    if place.get("label") != record["label"]:
        findings.add("registry_label", f"{path}.label", f"the label must be '{record['label']}'.")
    if place.get("country") != record["country"]:
        findings.add(
            "registry_country", f"{path}.country", f"the country must be {record['country']}."
        )
    lat, lon = place.get("lat"), place.get("lon")
    close = _is_number(lat) and _is_number(lon)
    if close:
        close = (
            abs(lat - record["lat"]) <= COORDINATE_TOLERANCE_DEGREES
            and abs(lon - record["lon"]) <= COORDINATE_TOLERANCE_DEGREES
        )
    if not close:
        findings.add(
            "registry_coordinates",
            f"{path}.lat",
            f"coordinates must match the record within {COORDINATE_TOLERANCE_DEGREES:g} degrees.",
        )
    if place.get("precision") != record["precision"]:
        findings.add(
            "registry_precision",
            f"{path}.precision",
            f"precision must be '{record['precision']}'.",
        )


def check_catalogue(
    bundles: dict[str, dict[str, Any]], makers_doc: object, places_doc: object
) -> Findings:
    """Every registry check across the catalogue: the records, each bundle against them, and the
    records that no bundle names (a warning)."""
    findings = Findings()
    registry = load_registry(makers_doc, places_doc, findings)
    used: set[str] = set()
    for bundle_id in sorted(bundles):
        _check_bundle(bundle_id, bundles[bundle_id], registry, findings, used)
    for rid in sorted((set(registry.makers) | set(registry.places)) - used):
        findings.warn("registry_unused", f"registry {rid}", f"{rid} is named by no bundle.")
    return findings
