#!/usr/bin/env python3
"""Migrate the v1 seed bundle to schema 2.0. Idempotent: re-running rewrites identical output.

Reads data/products/xlab-rs7.json and writes data/products/xlab-rs7/bundle.json and
data/products/index.json. Claim text, quotes, snapshot content and hashes are left untouched.
"""

from __future__ import annotations

import copy
import json
import sys
from pathlib import Path
from typing import Any, NoReturn

REPO_ROOT = Path(__file__).resolve().parents[1]
SOURCE = REPO_ROOT / "data/products/xlab-rs7.json"
TARGET = REPO_ROOT / "data/products/xlab-rs7/bundle.json"
INDEX = REPO_ROOT / "data/products/index.json"

ACCEPTED_VERSIONS = ("1.0", "2.0")
# Place id -> (ISO 3166-1 alpha-2 country, label prefix the file must carry).
PLACES: dict[str, tuple[str, str]] = {
    "san-francisco": ("US", "San Francisco ·"),
    "shenzhen": ("CN", "Shenzhen ·"),
    "dongguan": ("CN", "Dongguan ·"),
    "svay-rieng": ("KH", "Svay Rieng ·"),
}
# Node kind -> chain_tier. Actors sit outside the chain of production.
CHAIN_TIERS: dict[str, int | None] = {"product": 0, "component": 1, "actor": None}
HERO_NODE_IDS = ["frame", "rear_derailleur", "wheelset", "tires"]
ILLUSTRATION: dict[str, Any] = {"asset": "illustration.svg", "view_box": [1000, 540], "parts": []}
TOP_LEVEL_ORDER = [
    "schema_version",
    "id",
    "title",
    "subtitle",
    "researched_at",
    "product_scope",
    "hero_node_ids",
    "illustration",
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
]


def fail(message: str) -> NoReturn:
    raise SystemExit(f"migrate_v1_to_v2: {message}")


def with_key_after(record: dict[str, Any], after: str, key: str, value: Any) -> dict[str, Any]:
    """Insert key after another key, unless it is already present."""
    if key in record:
        return record
    items: list[tuple[str, Any]] = []
    for name, current in record.items():
        items.append((name, current))
        if name == after:
            items.append((key, value))
    if after not in record:
        items.append((key, value))
    return dict(items)


def migrate_place(place: dict[str, Any]) -> dict[str, Any]:
    place_id = place.get("id")
    if place_id not in PLACES:
        fail(f"unknown place id {place_id!r}; add it to PLACES after checking its label")
    country, label_prefix = PLACES[place_id]
    label = place.get("label")
    if not isinstance(label, str) or not label.startswith(label_prefix):
        fail(f"place {place_id!r} has label {label!r}, expected it to start with {label_prefix!r}")
    return with_key_after(place, "label", "country", country)


def migrate_node(node: dict[str, Any], node_ids: set[str]) -> dict[str, Any]:
    kind = node.get("kind")
    if kind not in CHAIN_TIERS:
        fail(f"node {node.get('id')!r} has kind {kind!r}, which has no chain_tier rule")
    node_ids.add(str(node.get("id")))
    return with_key_after(node, "category", "chain_tier", CHAIN_TIERS[kind])


def migrate(source: dict[str, Any]) -> dict[str, Any]:
    if source.get("schema_version") not in ACCEPTED_VERSIONS:
        fail(f"unsupported schema_version {source.get('schema_version')!r}")
    bundle = copy.deepcopy(source)
    bundle["schema_version"] = "2.0"

    node_ids: set[str] = set()
    bundle["nodes"] = [migrate_node(node, node_ids) for node in bundle.get("nodes", [])]
    missing_hero = [node_id for node_id in HERO_NODE_IDS if node_id not in node_ids]
    if missing_hero:
        fail(f"hero nodes missing from the bundle: {missing_hero}")

    bundle["claims"] = [with_key_after(claim, "scope", "tier", "cited") for claim in bundle["claims"]]
    bundle["places"] = [migrate_place(place) for place in bundle.get("places", [])]
    bundle.setdefault("hero_node_ids", list(HERO_NODE_IDS))
    bundle.setdefault("illustration", copy.deepcopy(ILLUSTRATION))
    bundle.setdefault("processes", [])
    bundle.setdefault("routes", [])

    ordered = {name: bundle[name] for name in TOP_LEVEL_ORDER if name in bundle}
    ordered.update((name, value) for name, value in bundle.items() if name not in ordered)
    return ordered


def dump(value: Any) -> str:
    return json.dumps(value, indent=2, ensure_ascii=False) + "\n"


def main() -> int:
    source = json.loads(SOURCE.read_text(encoding="utf-8"))
    bundle = migrate(source)
    index = [{"id": bundle["id"], "title": bundle["title"], "subtitle": bundle["subtitle"]}]

    TARGET.parent.mkdir(parents=True, exist_ok=True)
    TARGET.write_text(dump(bundle), encoding="utf-8")
    INDEX.write_text(dump(index), encoding="utf-8")
    print(f"wrote {TARGET.relative_to(REPO_ROOT)}")
    print(f"wrote {INDEX.relative_to(REPO_ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
