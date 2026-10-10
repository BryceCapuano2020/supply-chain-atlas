"""A small, fully fictional schema 2.0 bundle and helpers for building variants of it."""

from __future__ import annotations

import hashlib
import importlib.util
import sys
from pathlib import Path
from types import ModuleType
from typing import Any

from scv_validator import validate_bundle

SCRIPTS = Path(__file__).resolve().parents[3] / "scripts"


def load_script(name: str) -> ModuleType:
    """Import a repository script by path. Scripts under scripts/ are not a package."""
    path = SCRIPTS / f"{name}.py"
    spec = importlib.util.spec_from_file_location(f"script_{name}", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    # Registered first, so dataclasses and other code that looks the module up can find it.
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


STAMP = "2026-10-10T03:00:00Z"
URL = "https://example.test/bike?variant=mechanical"
CONTENT = "Frame | Acme Carbon Frame, Demo T-700"
QUOTE = "Acme Carbon Frame, Demo T-700"


def sha(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def citation(snapshot_id: str = "spec-table", source_id: str = "retailer") -> dict[str, Any]:
    return {
        "source_id": source_id,
        "snapshot_id": snapshot_id,
        "locator": "Components table, Frame row",
        "quote": QUOTE,
    }


def valid_bundle() -> dict[str, Any]:
    """A schema 2.0 bundle that passes every rule."""
    return {
        "schema_version": "2.0",
        "id": "test-bike",
        "title": "Test Bike",
        "subtitle": "Mechanical build",
        "researched_at": STAMP,
        "product_scope": "Retailer-published build; individual parts not inspected",
        "hero_node_ids": ["frame"],
        "illustration": {
            "asset": "illustration.svg",
            "view_box": [1000, 540],
            "parts": [{"node_id": "frame", "group_id": "frame", "explode": {"dx": 0, "dy": -40}}],
        },
        "sources": [
            {
                "id": "retailer",
                "title": "Bike listing",
                "publisher": "Example Bikes",
                "url": URL,
                "kind": "retailer",
                "retrieved_at": STAMP,
            }
        ],
        "snapshots": [
            {
                "id": "spec-table",
                "source_id": "retailer",
                "original_url": URL,
                "capture_method": "web_extraction",
                "retrieved_at": STAMP,
                "content": CONTENT,
                "sha256": sha(CONTENT),
            }
        ],
        "nodes": [
            {
                "id": "bike",
                "label": "Bike",
                "kind": "product",
                "category": "road",
                "chain_tier": 0,
                "claim_ids": [],
            },
            {
                "id": "frame",
                "label": "Frame",
                "kind": "component",
                "category": "frameset",
                "chain_tier": 1,
                "claim_ids": ["frame-material"],
                "hotspot": {"x": 48, "y": 47},
            },
        ],
        "claims": [
            {
                "id": "frame-material",
                "subject_id": "frame",
                "predicate": "material",
                "value": "Demo T-700 carbon",
                "statement": "The retailer lists a Demo T-700 carbon frame.",
                "status": "documented",
                "scope": "published_build",
                "tier": "cited",
                "citations": [citation()],
                "premise_claim_ids": [],
                "conflicts_with": [],
            }
        ],
        "edges": [
            {
                "id": "frame-on-bike",
                "source": "frame",
                "target": "bike",
                "relationship": "listed_component",
                "claim_ids": ["frame-material"],
            }
        ],
        "places": [],
        "processes": [],
        "routes": [],
        "chapters": [],
        "gaps": [],
    }


def codes(bundle: object) -> set[str]:
    return {finding["code"] for finding in validate_bundle(bundle)["findings"]}


def node(
    node_id: str, kind: str, chain_tier: object, claim_ids: list[str] | None = None
) -> dict[str, Any]:
    return {
        "id": node_id,
        "label": node_id.title(),
        "kind": kind,
        "category": "fixture",
        "chain_tier": chain_tier,
        "claim_ids": list(claim_ids or []),
    }


def claim(claim_id: str, subject_id: str, **fields: Any) -> dict[str, Any]:
    """A documented, cited claim on the given subject, with fields overridden."""
    record: dict[str, Any] = {
        "id": claim_id,
        "subject_id": subject_id,
        "predicate": "material",
        "value": "Demo T-700 carbon",
        "statement": "The retailer lists a Demo T-700 carbon frame.",
        "status": "documented",
        "scope": "published_build",
        "tier": "cited",
        "citations": [citation()],
        "premise_claim_ids": [],
        "conflicts_with": [],
    }
    record.update(fields)
    return record


def probable_claim(claim_id: str, subject_id: str, **fields: Any) -> dict[str, Any]:
    """An industry-level claim: tier, status and scope all say probable."""
    return claim(
        claim_id,
        subject_id,
        predicate="typical_material",
        value="Demo T-700 carbon",
        statement="Frames of this class are typically made from carbon fibre.",
        status="industry_typical",
        scope="industry_context",
        tier="probable",
        **fields,
    )


def attach(bundle: dict[str, Any], record: dict[str, Any]) -> dict[str, Any]:
    """Append a claim and list it on its subject node, as the gate requires."""
    bundle["claims"].append(record)
    for item in bundle["nodes"]:
        if item["id"] == record["subject_id"]:
            item["claim_ids"].append(record["id"])
    return record


def place(place_id: str, country: str = "US", node_ids: list[str] | None = None) -> dict[str, Any]:
    """A city-precision place that lists the frame node, unless node_ids says otherwise."""
    return {
        "id": place_id,
        "label": place_id.title(),
        "lat": 10.0,
        "lon": 20.0,
        "country": country,
        "precision": "city",
        "role": "fixture",
        "claim_ids": [],
        "node_ids": ["frame"] if node_ids is None else list(node_ids),
    }


def process(
    process_id: str, node_id: str = "frame", order: object = 1, **fields: Any
) -> dict[str, Any]:
    record: dict[str, Any] = {
        "id": process_id,
        "node_id": node_id,
        "order": order,
        "title": "Fixture step",
        "summary": "Fixture summary.",
        "place_id": None,
        "claim_ids": ["frame-material"],
    }
    record.update(fields)
    return record


def route(
    route_id: str, *, tier: str = "cited", claim_ids: list[str] | None = None, **fields: Any
) -> dict[str, Any]:
    record: dict[str, Any] = {
        "id": route_id,
        "from_place_id": "origin-a",
        "to_place_id": "origin-b",
        "mode": "sea",
        "node_ids": ["frame"],
        "claim_ids": list(claim_ids) if claim_ids is not None else ["frame-material"],
        "tier": tier,
    }
    record.update(fields)
    return record


def with_two_places(bundle: dict[str, Any]) -> dict[str, Any]:
    bundle["places"] = [place("origin-a", "US"), place("origin-b", "CN")]
    return bundle
