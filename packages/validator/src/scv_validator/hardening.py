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


def _unknown_keys(findings: Findings, path: str, record: dict[str, Any], kind: str) -> None:
    allowed = ALLOWED_KEYS[kind]
    for key in record:
        if key not in allowed:
            findings.add(
                "unknown_field",
                f"{path}.{key}",
                f"'{key}' is not a {kind} key in the contract.",
            )


def check_unknown_fields(ctx: Context) -> None:
    """R18: every entity holds exactly the keys the contract names."""
    findings = ctx.findings
    _unknown_keys(findings, "$", ctx.bundle, "bundle")
    for name, kind in ENTITY_COLLECTIONS:
        for i, record in ctx.dict_items(name):
            path = f"$.{name}[{i}]"
            _unknown_keys(findings, path, record, kind)
            if kind == "node" and isinstance(record.get("hotspot"), dict):
                _unknown_keys(findings, f"{path}.hotspot", record["hotspot"], "hotspot")
            if kind == "claim" and isinstance(record.get("citations"), list):
                for j, citation in enumerate(record["citations"]):
                    if isinstance(citation, dict):
                        _unknown_keys(findings, f"{path}.citations[{j}]", citation, "citation")
    illustration = ctx.bundle.get("illustration")
    if isinstance(illustration, dict):
        _unknown_keys(findings, "$.illustration", illustration, "illustration")
        parts = illustration.get("parts")
        for j, part in enumerate(parts if isinstance(parts, list) else []):
            if isinstance(part, dict):
                path = f"$.illustration.parts[{j}]"
                _unknown_keys(findings, path, part, "part")
                if isinstance(part.get("explode"), dict):
                    _unknown_keys(findings, f"{path}.explode", part["explode"], "explode")


def check_future_timestamps(ctx: Context) -> None:
    """Every researched_at and retrieved_at is no later than the validation moment plus a day."""
    limit = ctx.now + FUTURE_TOLERANCE
    checks: list[tuple[str, object]] = [("$.researched_at", ctx.bundle.get("researched_at"))]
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
