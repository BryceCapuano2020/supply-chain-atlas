"""Checks that apply to every entity: finite numbers (non_finite_number), exact key sets
(R18, unknown_field) and timestamps that are not in the future (timestamp_in_future).
"""

from __future__ import annotations

import math
from datetime import timedelta
from typing import Any

from scv_validator.common import parse_timestamp
from scv_validator.context import Context
from scv_validator.report import Findings
from scv_validator.vocab import (
    JOURNEY_KEYS,
    V21_BUNDLE_KEYS,
    V21_NODE_KEYS,
    V22_NODE_KEYS,
    V22_PLACE_KEYS,
)

FUTURE_TOLERANCE = timedelta(days=1)

# R18: the keys each entity may hold. Only nodes[].hotspot and places[].coordinate_note are
# optional; every other key listed here is required by the contract.
ALLOWED_KEYS: dict[str, frozenset[str]] = {
    "bundle": frozenset(
        {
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
        }
    ),
    "source": frozenset({"id", "title", "publisher", "url", "kind", "retrieved_at"}),
    "snapshot": frozenset(
        {
            "id",
            "source_id",
            "original_url",
            "capture_method",
            "retrieved_at",
            "content",
            "sha256",
        }
    ),
    "node": frozenset({"id", "label", "kind", "category", "chain_tier", "claim_ids", "hotspot"}),
    "hotspot": frozenset({"x", "y"}),
    "claim": frozenset(
        {
            "id",
            "subject_id",
            "predicate",
            "value",
            "statement",
            "status",
            "scope",
            "tier",
            "citations",
            "premise_claim_ids",
            "conflicts_with",
        }
    ),
    "citation": frozenset({"source_id", "snapshot_id", "locator", "quote"}),
    "edge": frozenset({"id", "source", "target", "relationship", "claim_ids"}),
    "place": frozenset(
        {
            "id",
            "label",
            "lat",
            "lon",
            "country",
            "precision",
            "role",
            "claim_ids",
            "node_ids",
            "coordinate_note",
        }
    ),
    "process": frozenset({"id", "node_id", "order", "title", "summary", "place_id", "claim_ids"}),
    "route": frozenset(
        {
            "id",
            "from_place_id",
            "to_place_id",
            "mode",
            "node_ids",
            "claim_ids",
            "tier",
        }
    ),
    "illustration": frozenset({"asset", "view_box", "parts"}),
    "part": frozenset({"node_id", "group_id", "explode"}),
    "explode": frozenset({"dx", "dy"}),
    "chapter": frozenset({"id", "title", "node_ids", "claim_ids"}),
    "gap": frozenset({"id", "title", "description", "node_ids"}),
}

# Schema 2.1 adds catalog fields to the bundle, the lead claims to a node and the journey titles.
# Anything 2.0 does not name is an unknown field in a 2.0 bundle (R18).
ALLOWED_KEYS_V21: dict[str, frozenset[str]] = {
    **ALLOWED_KEYS,
    "bundle": ALLOWED_KEYS["bundle"] | V21_BUNDLE_KEYS,
    "node": ALLOWED_KEYS["node"] | V21_NODE_KEYS,
    "journey": JOURNEY_KEYS,
}
# Schema 2.2 adds the registry keys to a node and to a place.
ALLOWED_KEYS_V22: dict[str, frozenset[str]] = {
    **ALLOWED_KEYS_V21,
    "node": ALLOWED_KEYS_V21["node"] | V22_NODE_KEYS,
    "place": ALLOWED_KEYS_V21["place"] | V22_PLACE_KEYS,
}
ALLOWED_KEYS_BY_VERSION: dict[str, dict[str, frozenset[str]]] = {
    "2.0": ALLOWED_KEYS,
    "2.1": ALLOWED_KEYS_V21,
    "2.2": ALLOWED_KEYS_V22,
}

ENTITY_COLLECTIONS: tuple[tuple[str, str], ...] = (
    ("sources", "source"),
    ("snapshots", "snapshot"),
    ("nodes", "node"),
    ("claims", "claim"),
    ("edges", "edge"),
    ("places", "place"),
    ("processes", "process"),
    ("routes", "route"),
    ("chapters", "chapter"),
    ("gaps", "gap"),
)


def check_non_finite(bundle: dict[str, Any], findings: Findings) -> None:
    """Report every NaN or infinite float, found without recursion so depth cannot crash it."""
    stack: list[tuple[str, object]] = [("$", bundle)]
    while stack:
        path, value = stack.pop()
        if isinstance(value, float):
            if not math.isfinite(value):
                findings.add(
                    "non_finite_number",
                    path,
                    "Numbers must be finite; NaN and infinity cannot be stored in a bundle.",
                )
        elif isinstance(value, dict):
            stack.extend((f"{path}.{key}", child) for key, child in value.items())
        elif isinstance(value, list):
            stack.extend((f"{path}[{i}]", child) for i, child in enumerate(value))


def _unknown_keys(
    findings: Findings,
    path: str,
    record: dict[str, Any],
    kind: str,
    allowed: dict[str, frozenset[str]],
) -> None:
    for key in record:
        if key not in allowed[kind]:
            findings.add(
                "unknown_field",
                f"{path}.{key}",
                f"'{key}' is not a {kind} key in the contract.",
            )


def check_unknown_fields(ctx: Context) -> None:
    """R18: every entity holds exactly the keys the contract names, for its schema version."""
    findings = ctx.findings
    version = ctx.bundle.get("schema_version")
    known = ALLOWED_KEYS_BY_VERSION.get(version) if isinstance(version, str) else None
    allowed = known if known is not None else ALLOWED_KEYS_V22
    _unknown_keys(findings, "$", ctx.bundle, "bundle", allowed)
    for name, kind in ENTITY_COLLECTIONS:
        for i, record in ctx.dict_items(name):
            path = f"$.{name}[{i}]"
            _unknown_keys(findings, path, record, kind, allowed)
            if kind == "node" and isinstance(record.get("hotspot"), dict):
                _unknown_keys(findings, f"{path}.hotspot", record["hotspot"], "hotspot", allowed)
            if kind == "claim" and isinstance(record.get("citations"), list):
                for j, citation in enumerate(record["citations"]):
                    if isinstance(citation, dict):
                        _unknown_keys(
                            findings, f"{path}.citations[{j}]", citation, "citation", allowed
                        )
    illustration = ctx.bundle.get("illustration")
    if isinstance(illustration, dict):
        _unknown_keys(findings, "$.illustration", illustration, "illustration", allowed)
        parts = illustration.get("parts")
        for j, part in enumerate(parts if isinstance(parts, list) else []):
            if isinstance(part, dict):
                path = f"$.illustration.parts[{j}]"
                _unknown_keys(findings, path, part, "part", allowed)
                if isinstance(part.get("explode"), dict):
                    _unknown_keys(findings, f"{path}.explode", part["explode"], "explode", allowed)
    journey = ctx.bundle.get("journey")
    if isinstance(journey, dict) and "journey" in allowed["bundle"]:
        _unknown_keys(findings, "$.journey", journey, "journey", allowed)


def check_future_timestamps(ctx: Context) -> None:
    """Every researched_at and retrieved_at is no later than the validation moment plus a day."""
    limit = ctx.now + FUTURE_TOLERANCE
    checks: list[tuple[str, object]] = [
        ("$.researched_at", ctx.bundle.get("researched_at")),
        ("$.revised_at", ctx.bundle.get("revised_at")),
    ]
    for i, source in ctx.dict_items("sources"):
        checks.append((f"$.sources[{i}].retrieved_at", source.get("retrieved_at")))
    for i, snapshot in ctx.dict_items("snapshots"):
        checks.append((f"$.snapshots[{i}].retrieved_at", snapshot.get("retrieved_at")))
    for path, value in checks:
        parsed = parse_timestamp(value)
        if parsed is not None and parsed > limit:
            ctx.findings.add(
                "timestamp_in_future",
                path,
                "Timestamp is later than the validation time plus one day.",
            )
