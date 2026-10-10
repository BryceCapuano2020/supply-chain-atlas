"""Mechanical source-linkage checks for product bundles.

Passing this gate means the bundle is internally consistent with the retained
evidence it supplies. It does not establish that a source's assertions are
true or that the source itself is authoritative. ``bundle_sha256`` identifies
the canonical parsed JSON value (sorted keys, compact separators, UTF-8), so
insignificant source-file formatting does not change it. The server separately
reports ``raw_sha256`` for the exact UTF-8 bytes returned by the published route.
"""

from __future__ import annotations

import hashlib
import json
import re
import sys
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit


ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$")
STATUSES = {"documented", "manufacturer_claim", "inferred", "anecdotal", "owner_reported", "unknown"}
SCOPES = {"published_build", "company_context", "owner_unit", "other_units"}
SOURCE_KINDS = {
    "manufacturer", "retailer", "government", "reportage", "regulatory_mirror",
    "owner_anecdote", "owner_statement", "contractor", "industry_reporting",
    "manufacturer_catalog",
}
UNKNOWN_TERMS = (
    "unknown", "unverified", "not established", "unresolved", "cannot determine",
    "not identified", "not specified", "no source", "not confirmed", "unclear",
)
ORIGIN_TERMS = ("origin", "manufactur", "factory", "assembly", "assembled", "plant", "made in", "country of")
MAX_SNAPSHOT_CHARS = 20_000


def _canonical_bytes(value: Any) -> bytes:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")


def strict_json_loads(text: str) -> Any:
    """Parse standard JSON, rejecting duplicate object keys and NaN/Infinity."""
    def object_from_pairs(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
        result: dict[str, Any] = {}
        for key, value in pairs:
            if key in result:
                raise ValueError(f"Duplicate JSON object key: {key}")
            result[key] = value
        return result

    def reject_constant(value: str) -> None:
        raise ValueError(f"Invalid JSON numeric constant: {value}")

    return json.loads(text, object_pairs_hook=object_from_pairs, parse_constant=reject_constant)


def _valid_timestamp(value: Any) -> bool:
    if not isinstance(value, str) or not value:
        return False
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return False
    return parsed.tzinfo is not None and parsed.utcoffset() is not None


def _safe_url(value: Any) -> bool:
    if value is None:
        return True
    if not isinstance(value, str) or not value or value != value.strip():
        return False
    try:
        parts = urlsplit(value)
        return parts.scheme in ("http", "https") and bool(parts.netloc) and not parts.username and not parts.password
    except ValueError:
        return False


def validate_bundle(bundle: Any) -> dict[str, Any]:
    findings: list[dict[str, str]] = []

    def add(code: str, path: str, message: str) -> None:
        findings.append({"code": code, "path": path, "message": message, "severity": "error"})

    if not isinstance(bundle, dict):
        return {
            "ok": False,
            "findings": [{"code": "bundle_type", "path": "$", "message": "Bundle must be a JSON object.", "severity": "error"}],
            "checked_claims": 0,
            "checked_snapshots": 0,
            "bundle_sha256": hashlib.sha256(b"null").hexdigest(),
        }

    try:
        bundle_hash = hashlib.sha256(_canonical_bytes(bundle)).hexdigest()
    except (TypeError, ValueError):
        bundle_hash = hashlib.sha256(b"invalid-json-value").hexdigest()
        add("non_json_value", "$", "Bundle contains a value that cannot be represented as JSON.")

    for key in ("schema_version", "id", "title", "subtitle", "researched_at", "product_scope"):
        if not isinstance(bundle.get(key), str) or not bundle[key].strip():
            add("required_string", f"$.{key}", f"{key} must be a non-empty string.")
    if isinstance(bundle.get("id"), str) and not ID_RE.fullmatch(bundle["id"]):
        add("invalid_id", "$.id", "Bundle id must contain only letters, digits, underscores, or hyphens and cannot be a path.")
    if "researched_at" in bundle and not _valid_timestamp(bundle.get("researched_at")):
        add("invalid_timestamp", "$.researched_at", "Timestamp must be ISO-8601 and include a timezone.")

    def array(name: str) -> list[Any]:
        value = bundle.get(name)
        if not isinstance(value, list):
            add("required_array", f"$.{name}", f"{name} must be an array.")
            return []
        return value

    sources = array("sources")
    snapshots = array("snapshots")
    nodes = array("nodes")
    claims = array("claims")
    edges = array("edges")
    places = array("places")
    chapters = array("chapters")
    gaps = array("gaps")

    def index_entities(name: str, items: list[Any]) -> dict[str, dict[str, Any]]:
        result: dict[str, dict[str, Any]] = {}
        for i, item in enumerate(items):
            path = f"$.{name}[{i}]"
            if not isinstance(item, dict):
                add("entity_type", path, f"{name} entries must be objects.")
                continue
            entity_id = item.get("id")
            if not isinstance(entity_id, str) or not ID_RE.fullmatch(entity_id):
                add("invalid_id", f"{path}.id", "ID must contain only letters, digits, underscores, or hyphens.")
                continue
            if entity_id in result:
                add("duplicate_id", f"{path}.id", f"Duplicate {name} id: {entity_id}.")
            else:
                result[entity_id] = item
        return result

    source_map = index_entities("sources", sources)
    snapshot_map = index_entities("snapshots", snapshots)
    node_map = index_entities("nodes", nodes)
    claim_map = index_entities("claims", claims)
    edge_map = index_entities("edges", edges)
    place_map = index_entities("places", places)
    chapter_map = index_entities("chapters", chapters)
    gap_map = index_entities("gaps", gaps)

    for i, source in enumerate(sources):
        if not isinstance(source, dict):
            continue
        path = f"$.sources[{i}]"
        if not isinstance(source.get("title"), str) or not source["title"].strip():
            add("source_title", f"{path}.title", "Source title must be a non-empty string.")
        if not isinstance(source.get("publisher"), str) or not source["publisher"].strip():
            add("source_publisher", f"{path}.publisher", "Source publisher must be a non-empty string.")
        if not isinstance(source.get("kind"), str) or source.get("kind") not in SOURCE_KINDS:
            add("source_kind", f"{path}.kind", "Source kind is not recognized by the contract.")
        if not _safe_url(source.get("url")):
            add("source_url", f"{path}.url", "Source URL must be an exact HTTP(S) URL or null for conversation evidence.")
        if not _valid_timestamp(source.get("retrieved_at")):
            add("invalid_timestamp", f"{path}.retrieved_at", "Source retrieval time must be ISO-8601 with a timezone.")

    for i, snapshot in enumerate(snapshots):
        if not isinstance(snapshot, dict):
            continue
        path = f"$.snapshots[{i}]"
        source_id = snapshot.get("source_id")
        source = source_map.get(source_id) if isinstance(source_id, str) else None
        if source is None:
            add("snapshot_source", f"{path}.source_id", "Snapshot must reference an existing source.")
        elif snapshot.get("original_url") != source.get("url"):
            add("snapshot_url_mismatch", f"{path}.original_url", "Snapshot URL must exactly equal the linked source URL, including null conversation URLs.")
        if not isinstance(snapshot.get("capture_method"), str) or not snapshot["capture_method"].strip():
            add("capture_method", f"{path}.capture_method", "Capture method must be stated.")
        if not _valid_timestamp(snapshot.get("retrieved_at")):
            add("invalid_timestamp", f"{path}.retrieved_at", "Snapshot capture time must be ISO-8601 with a timezone.")
        content = snapshot.get("content")
        if not isinstance(content, str) or not content:
            add("snapshot_content", f"{path}.content", "Snapshot must retain non-empty evidence text.")
            continue
        if len(content) > MAX_SNAPSHOT_CHARS:
            add("snapshot_too_large", f"{path}.content", f"Evidence snapshots must be short excerpts of at most {MAX_SNAPSHOT_CHARS} characters, not whole-page archives.")
        expected = hashlib.sha256(content.encode("utf-8")).hexdigest()
        if snapshot.get("sha256") != expected:
            add("snapshot_hash_mismatch", f"{path}.sha256", "Snapshot SHA-256 does not match its exact UTF-8 content.")

    # Reverse index lets the gate verify that every claim attached to a node is also
    # explicitly owned by that node, rather than being a floating assertion.
    node_claim_refs: dict[str, set[str]] = {}
    for i, node in enumerate(nodes):
        if not isinstance(node, dict):
            continue
        path = f"$.nodes[{i}]"
        refs = node.get("claim_ids")
        if not isinstance(refs, list):
            add("node_claims", f"{path}.claim_ids", "Nodes must include a claim_ids array, even when empty.")
            refs = []
        node_id = node.get("id")
        if isinstance(node_id, str):
            node_claim_refs[node_id] = set()
        for j, ref in enumerate(refs):
            if not isinstance(ref, str) or ref not in claim_map:
                add("missing_claim", f"{path}.claim_ids[{j}]", "Node references an unknown claim.")
            else:
                if isinstance(node_id, str):
                    node_claim_refs[node_id].add(ref)
        hotspot = node.get("hotspot")
        if hotspot is not None:
            if not isinstance(hotspot, dict) or any(not isinstance(hotspot.get(axis), (int, float)) or isinstance(hotspot.get(axis), bool) or not 0 <= hotspot[axis] <= 100 for axis in ("x", "y")):
                add("hotspot", f"{path}.hotspot", "Hotspot x/y values must be percentages from 0 to 100.")

    def validate_refs(field: str, refs: Any, target: dict[str, Any], path: str) -> None:
        if not isinstance(refs, list):
            add("reference_array", path, f"{field} must be an array.")
            return
        for j, ref in enumerate(refs):
            if not isinstance(ref, str) or ref not in target:
                add("missing_reference", f"{path}[{j}]", f"{field} references an unknown ID.")

    citation_source_kinds: dict[str, set[str]] = {}
    premises: dict[str, list[str]] = {}
    for i, claim in enumerate(claims):
        if not isinstance(claim, dict):
            continue
        path = f"$.claims[{i}]"
        cid = claim.get("id")
        subject_id = claim.get("subject_id")
        if not isinstance(subject_id, str) or subject_id not in node_map:
            add("claim_subject", f"{path}.subject_id", "Claim subject must reference an existing node.")
        elif isinstance(cid, str) and cid not in node_claim_refs.get(subject_id, set()):
            add("claim_not_attached", f"{path}.subject_id", "Claim subject node must list this claim in claim_ids.")
        for field in ("predicate", "value", "statement"):
            if not isinstance(claim.get(field), str) or not claim[field].strip():
                add("claim_field", f"{path}.{field}", f"Claim {field} must be a non-empty string.")
        status = claim.get("status")
        scope = claim.get("scope")
        if not isinstance(status, str) or status not in STATUSES:
            add("claim_status", f"{path}.status", "Claim status is not recognized by the contract.")
        if not isinstance(scope, str) or scope not in SCOPES:
            add("claim_scope", f"{path}.scope", "Claim scope is not recognized by the contract.")
        citations = claim.get("citations")
        citation_kinds: set[str] = set()
        if not isinstance(citations, list):
            add("citations_array", f"{path}.citations", "Citations must be an array.")
            citations = []
        for j, citation in enumerate(citations):
            cpath = f"{path}.citations[{j}]"
            if not isinstance(citation, dict):
                add("citation_type", cpath, "Citation must be an object.")
                continue
            sid, snapid = citation.get("source_id"), citation.get("snapshot_id")
            src = source_map.get(sid) if isinstance(sid, str) else None
            snap = snapshot_map.get(snapid) if isinstance(snapid, str) else None
            if src is None:
                add("citation_source", f"{cpath}.source_id", "Citation must reference an existing source.")
            else:
                if isinstance(src.get("kind"), str) and src.get("kind") in SOURCE_KINDS:
                    citation_kinds.add(src["kind"])
            if snap is None:
                add("citation_snapshot", f"{cpath}.snapshot_id", "Citation must reference an existing evidence snapshot.")
            elif isinstance(sid, str) and snap.get("source_id") != sid:
                add("citation_linkage", f"{cpath}.snapshot_id", "Citation snapshot must belong to the cited source.")
            if not isinstance(citation.get("locator"), str) or not citation["locator"].strip():
                add("citation_locator", f"{cpath}.locator", "Citation must identify the evidence location.")
            quote = citation.get("quote")
            if not isinstance(quote, str) or not quote:
                add("citation_quote", f"{cpath}.quote", "Citation must retain an exact non-empty quote.")
            elif isinstance(snap, dict) and isinstance(snap.get("content"), str) and quote not in snap["content"]:
                add("quote_mismatch", f"{cpath}.quote", "Citation quote must match a substring of the retained snapshot exactly.")
        if isinstance(cid, str):
            citation_source_kinds[cid] = citation_kinds
        # Every claim that asserts sourced information must point to evidence. An
        # unknown can be a documented gap, but is also cited if sources were reviewed.
        if isinstance(status, str) and status in {"documented", "manufacturer_claim", "inferred", "anecdotal", "owner_reported"} and not citations:
            add("claim_without_citation", f"{path}.citations", "Sourced claims require at least one citation.")
        if status == "manufacturer_claim" and "manufacturer" not in citation_kinds and "manufacturer_catalog" not in citation_kinds:
            add("manufacturer_status_source", f"{path}.citations", "manufacturer_claim must cite a manufacturer or manufacturer_catalog source.")
        if status == "anecdotal" and "owner_anecdote" not in citation_kinds:
            add("anecdote_status_source", f"{path}.citations", "anecdotal claims must cite an owner_anecdote source.")
        if status == "owner_reported" and "owner_statement" not in citation_kinds:
            add("owner_status_source", f"{path}.citations", "owner_reported claims must cite an owner_statement source.")
        if status == "documented" and citation_kinds and citation_kinds.issubset({"manufacturer", "manufacturer_catalog", "owner_anecdote", "owner_statement"}):
            add("evidence_laundering", f"{path}.status", "Manufacturer assertions and owner evidence cannot serve as the sole support for an independently documented claim.")
        statement = claim.get("statement")
        if status == "unknown" and isinstance(statement, str) and not any(term in statement.lower() for term in UNKNOWN_TERMS):
            add("unknown_certainty", f"{path}.statement", "Unknown claims must explicitly state uncertainty or that evidence is missing.")
        predicate = claim.get("predicate", "")
        value = claim.get("value", "")
        origin_assertion = any(
            isinstance(field, str) and any(term in field.lower() for term in ORIGIN_TERMS)
            for field in (predicate, value, statement)
        )
        if scope == "owner_unit" and status != "unknown" and origin_assertion:
            if "owner_statement" not in citation_kinds:
                add("owner_origin_scope", f"{path}.scope", "Company context and other-owner anecdotes cannot establish origin for this owner's unit; cite direct owner evidence.")
        premise_ids = claim.get("premise_claim_ids")
        if not isinstance(premise_ids, list):
            add("premises_array", f"{path}.premise_claim_ids", "premise_claim_ids must be an array.")
            premise_ids = []
        validate_refs("premise_claim_ids", premise_ids, claim_map, f"{path}.premise_claim_ids")
        if isinstance(cid, str):
            premises[cid] = [p for p in premise_ids if isinstance(p, str)]
        if status == "inferred" and not premise_ids:
            add("inference_without_premises", f"{path}.premise_claim_ids", "Inferences must identify at least one premise claim.")
        conflicts = claim.get("conflicts_with")
        if not isinstance(conflicts, list):
            add("conflicts_array", f"{path}.conflicts_with", "conflicts_with must be an array.")
            conflicts = []
        validate_refs("conflicts_with", conflicts, claim_map, f"{path}.conflicts_with")
        if isinstance(cid, str):
            for j, other_id in enumerate(conflicts):
                other = claim_map.get(other_id) if isinstance(other_id, str) else None
                if isinstance(other, dict) and cid not in (other.get("conflicts_with") if isinstance(other.get("conflicts_with"), list) else []):
                    add("conflict_not_reciprocal", f"{path}.conflicts_with[{j}]", "Conflict links must be reciprocal.")

    # Premise graph cycle check by DFS; cycles invalidate provenance reasoning.
    state: dict[str, int] = {}
    reported_cycles: set[str] = set()

    def visit(claim_id: str, chain: list[str]) -> None:
        mark = state.get(claim_id, 0)
        if mark == 1:
            cycle = " -> ".join(chain + [claim_id])
            if cycle not in reported_cycles:
                add("premise_cycle", "$.claims", f"Inference premise graph contains a cycle: {cycle}.")
                reported_cycles.add(cycle)
            return
        if mark == 2:
            return
        state[claim_id] = 1
        for parent in premises.get(claim_id, []):
            if parent in claim_map:
                visit(parent, chain + [claim_id])
        state[claim_id] = 2

    for claim_id in claim_map:
        visit(claim_id, [])

    for i, edge in enumerate(edges):
        if not isinstance(edge, dict):
            continue
        path = f"$.edges[{i}]"
        endpoints: set[str] = set()
        for field in ("source", "target"):
            endpoint = edge.get(field)
            if not isinstance(endpoint, str) or endpoint not in node_map:
                add("edge_node", f"{path}.{field}", "Edge endpoints must reference existing nodes.")
            else:
                endpoints.add(endpoint)
        edge_claim_ids = edge.get("claim_ids")
        if not isinstance(edge_claim_ids, list) or not edge_claim_ids:
            add("edge_claims", f"{path}.claim_ids", "Every relationship edge must link at least one supporting claim.")
            edge_claim_ids = []
        validate_refs("claim_ids", edge_claim_ids, claim_map, f"{path}.claim_ids")
        for j, claim_id in enumerate(edge_claim_ids):
            claim = claim_map.get(claim_id) if isinstance(claim_id, str) else None
            if isinstance(claim, dict) and claim.get("subject_id") not in endpoints:
                add("edge_claim_subject", f"{path}.claim_ids[{j}]", "An edge may only link claims whose subject is one of its endpoint nodes.")
    for name, items, mapping in (("places", places, place_map), ("chapters", chapters, chapter_map)):
        for i, item in enumerate(items):
            if not isinstance(item, dict):
                continue
            path = f"$.{name}[{i}]"
            validate_refs("node_ids", item.get("node_ids", []), node_map, f"{path}.node_ids") if name == "places" else validate_refs("node_ids", item.get("node_ids", []), node_map, f"{path}.node_ids")
            validate_refs("claim_ids", item.get("claim_ids", []), claim_map, f"{path}.claim_ids")
            if name == "places":
                for key in ("lat", "lon"):
                    val = item.get(key)
                    if not isinstance(val, (int, float)) or isinstance(val, bool) or not (-90 <= val <= 90 if key == "lat" else -180 <= val <= 180):
                        add("place_coordinate", f"{path}.{key}", f"{key} must be a valid latitude/longitude number.")
    for i, gap in enumerate(gaps):
        if isinstance(gap, dict):
            validate_refs("node_ids", gap.get("node_ids", []), node_map, f"$.gaps[{i}].node_ids")
            if "claim_ids" in gap:
                validate_refs("claim_ids", gap.get("claim_ids"), claim_map, f"$.gaps[{i}].claim_ids")

    return {
        "ok": not findings,
        "findings": findings,
        "checked_claims": len(claim_map),
        "checked_snapshots": len(snapshot_map),
        "bundle_sha256": bundle_hash,
    }


def main(argv: list[str] | None = None) -> int:
    args = argv if argv is not None else sys.argv[1:]
    if len(args) != 1:
        print("Usage: python3 -m backend.integrity BUNDLE.json", file=sys.stderr)
        return 2
    path = Path(args[0])
    try:
        bundle = strict_json_loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError, ValueError) as exc:
        print(json.dumps({"ok": False, "error": str(exc), "findings": [{"code": "input_read", "path": str(path), "message": "Could not read a valid UTF-8 JSON bundle.", "severity": "error"}]}, ensure_ascii=False))
        return 1
    report = validate_bundle(bundle)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
