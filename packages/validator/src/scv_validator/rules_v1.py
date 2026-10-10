"""Source-linkage rules carried over from the v1 gate, part of the legacy backend that was removed.
See docs/DECISIONS.md, ADR-1.

Every rule here still applies to schema 2.0 bundles. The v2 rules in rules_v2 and rules_v3
add to these and do not relax any of them.
"""

from __future__ import annotations

import unicodedata
from typing import Any

from scv_validator.common import (
    MIN_QUOTE_CHARS,
    check_refs,
    check_text,
    has_meaning,
    is_id,
    is_member,
    is_number,
    is_text_space,
    safe_url,
    valid_timestamp,
)
from scv_validator.context import Context
from scv_validator.graph import example_cycle, strongly_connected
from scv_validator.jsonio import text_sha256
from scv_validator.vocab import (
    MANUFACTURER_OR_OWNER_KINDS,
    MAX_SNAPSHOT_CHARS,
    NULL_URL_KINDS,
    ORIGIN_TERMS,
    SCOPES,
    SOURCE_KINDS,
    SOURCED_STATUSES,
    STATUSES,
    UNKNOWN_TERMS,
)


def check_top_level(ctx: Context) -> None:
    bundle = ctx.bundle
    for key in ("id", "title", "subtitle", "researched_at", "product_scope"):
        check_text(
            ctx.findings,
            f"$.{key}",
            bundle.get(key),
            "required_string",
            f"{key} must be a non-empty string.",
        )
    bundle_id = bundle.get("id")
    if isinstance(bundle_id, str) and not is_id(bundle_id):
        ctx.findings.add(
            "invalid_id",
            "$.id",
            "Bundle id must contain only letters, digits, underscores, or hyphens "
            "and cannot be a path.",
        )
    if "researched_at" in bundle and not valid_timestamp(bundle.get("researched_at")):
        ctx.findings.add(
            "invalid_timestamp",
            "$.researched_at",
            "Timestamp must be ISO-8601 and include a timezone.",
        )


def _null_url_allowed(kind: object) -> bool:
    return is_member(kind, NULL_URL_KINDS)


def _source_url_allowed(source: dict[str, Any]) -> bool:
    url = source.get("url")
    if url is None:
        return _null_url_allowed(source.get("kind"))
    return safe_url(url)


def check_sources(ctx: Context) -> None:
    findings = ctx.findings
    for i, source in ctx.dict_items("sources"):
        path = f"$.sources[{i}]"
        check_text(
            findings,
            f"{path}.title",
            source.get("title"),
            "source_title",
            "Source title must be a non-empty string.",
        )
        check_text(
            findings,
            f"{path}.publisher",
            source.get("publisher"),
            "source_publisher",
            "Source publisher must be a non-empty string.",
        )
        if not is_member(source.get("kind"), SOURCE_KINDS):
            findings.add(
                "source_kind", f"{path}.kind", "Source kind is not recognized by the contract."
            )
        if "url" not in source or not _source_url_allowed(source):
            findings.add(
                "source_url",
                f"{path}.url",
                "Source URL must be an exact HTTP(S) URL. It may be null only for "
                "owner_statement and owner_anecdote sources.",
            )
        if not valid_timestamp(source.get("retrieved_at")):
            findings.add(
                "invalid_timestamp",
                f"{path}.retrieved_at",
                "Source retrieval time must be ISO-8601 with a timezone.",
            )


def check_snapshots(ctx: Context) -> None:
    findings = ctx.findings
    for i, snapshot in ctx.dict_items("snapshots"):
        path = f"$.snapshots[{i}]"
        source_id = snapshot.get("source_id")
        source = ctx.maps["sources"].get(source_id) if isinstance(source_id, str) else None
        if source is None:
            findings.add(
                "snapshot_source",
                f"{path}.source_id",
                "Snapshot must reference an existing source.",
            )
        elif "original_url" not in snapshot or snapshot["original_url"] != source.get("url"):
            findings.add(
                "snapshot_url_mismatch",
                f"{path}.original_url",
                "Snapshot URL must exactly equal the linked source URL.",
            )
        elif snapshot["original_url"] is None and not _null_url_allowed(source.get("kind")):
            findings.add(
                "snapshot_url_null",
                f"{path}.original_url",
                "Snapshot original_url may be null only when its source is an owner_statement "
                "or owner_anecdote.",
            )
        check_text(
            findings,
            f"{path}.capture_method",
            snapshot.get("capture_method"),
            "capture_method",
            "Capture method must be stated.",
        )
        capture_method = snapshot.get("capture_method")
        if isinstance(capture_method, str) and capture_method.endswith("_unverified"):
            findings.warn(
                "snapshot_unverified_capture",
                f"{path}.capture_method",
                "Snapshot was extracted but its source could not be re-read to confirm the "
                "quote; the claims it supports must say so.",
            )
        if not valid_timestamp(snapshot.get("retrieved_at")):
            findings.add(
                "invalid_timestamp",
                f"{path}.retrieved_at",
                "Snapshot capture time must be ISO-8601 with a timezone.",
            )
        content = snapshot.get("content")
        if not isinstance(content, str) or not content:
            findings.add(
                "snapshot_content",
                f"{path}.content",
                "Snapshot must retain non-empty evidence text.",
            )
            continue
        if not has_meaning(content):
            findings.add(
                "text_not_meaningful",
                f"{path}.content",
                "Snapshot text must contain at least one letter or digit.",
            )
        if len(content) > MAX_SNAPSHOT_CHARS:
            findings.add(
                "snapshot_too_large",
                f"{path}.content",
                f"Evidence snapshots must be short excerpts of at most {MAX_SNAPSHOT_CHARS} "
                "characters, not whole-page archives.",
            )
        expected = text_sha256(content)
        if expected is None:
            findings.add(
                "snapshot_content", f"{path}.content", "Snapshot content must be valid UTF-8 text."
            )
        elif snapshot.get("sha256") != expected:
            findings.add(
                "snapshot_hash_mismatch",
                f"{path}.sha256",
                "Snapshot SHA-256 does not match its exact UTF-8 content.",
            )


def _valid_hotspot(value: object) -> bool:
    if not isinstance(value, dict):
        return False
    return all(is_number(value.get(axis)) and 0 <= value[axis] <= 100 for axis in ("x", "y"))


def check_nodes(ctx: Context) -> None:
    findings = ctx.findings
    claim_map = ctx.maps["claims"]
    for i, node in ctx.dict_items("nodes"):
        path = f"$.nodes[{i}]"
        refs = node.get("claim_ids")
        if not isinstance(refs, list):
            findings.add(
                "node_claims",
                f"{path}.claim_ids",
                "Nodes must include a claim_ids array, even when empty.",
            )
            refs = []
        owned: set[str] = set()
        for j, ref in enumerate(refs):
            if not isinstance(ref, str) or ref not in claim_map:
                findings.add(
                    "missing_claim", f"{path}.claim_ids[{j}]", "Node references an unknown claim."
                )
            else:
                owned.add(ref)
        check_text(
            findings,
            f"{path}.label",
            node.get("label"),
            "text_not_meaningful",
            "Node label must be non-empty text.",
        )
        node_id = node.get("id")
        if isinstance(node_id, str):
            # Reverse index: a claim is only attached to a node that explicitly owns it.
            ctx.node_claim_refs.setdefault(node_id, owned)
        hotspot = node.get("hotspot")
        if hotspot is not None and not _valid_hotspot(hotspot):
            findings.add(
                "hotspot",
                f"{path}.hotspot",
                "Hotspot x/y values must be percentages from 0 to 100.",
            )


def _check_subject(ctx: Context, claim: dict[str, Any], cid: object, path: str) -> None:
    subject_id = claim.get("subject_id")
    if not isinstance(subject_id, str) or subject_id not in ctx.maps["nodes"]:
        ctx.findings.add(
            "claim_subject", f"{path}.subject_id", "Claim subject must reference an existing node."
        )
    elif isinstance(cid, str) and cid not in ctx.node_claim_refs.get(subject_id, set()):
        ctx.findings.add(
            "claim_not_attached",
            f"{path}.subject_id",
            "Claim subject node must list this claim in claim_ids.",
        )


def _check_citations(ctx: Context, citations: list[Any], path: str) -> set[str]:
    """Check each citation and return the kinds of the sources it cites."""
    findings = ctx.findings
    kinds: set[str] = set()
    for j, citation in enumerate(citations):
        cpath = f"{path}.citations[{j}]"
        if not isinstance(citation, dict):
            findings.add("citation_type", cpath, "Citation must be an object.")
            continue
        sid = citation.get("source_id")
        snapid = citation.get("snapshot_id")
        source = ctx.maps["sources"].get(sid) if isinstance(sid, str) else None
        snap = ctx.maps["snapshots"].get(snapid) if isinstance(snapid, str) else None
        if source is None:
            findings.add(
                "citation_source",
                f"{cpath}.source_id",
                "Citation must reference an existing source.",
            )
        elif is_member(source.get("kind"), SOURCE_KINDS):
            kinds.add(source["kind"])
        if snap is None:
            findings.add(
                "citation_snapshot",
                f"{cpath}.snapshot_id",
                "Citation must reference an existing evidence snapshot.",
            )
        elif isinstance(sid, str) and snap.get("source_id") != sid:
            findings.add(
                "citation_linkage",
                f"{cpath}.snapshot_id",
                "Citation snapshot must belong to the cited source.",
            )
        check_text(
            findings,
            f"{cpath}.locator",
            citation.get("locator"),
            "citation_locator",
            "Citation must identify the evidence location.",
        )
        _check_quote(ctx, citation.get("quote"), snap, f"{cpath}.quote")
    return kinds


def _visible_characters(text: str) -> int:
    return sum(1 for ch in text if not is_text_space(ch))


def _check_quote(ctx: Context, quote: object, snap: dict[str, Any] | None, path: str) -> None:
    """R17a and R17b, then the exact-substring test on NFC-normalised text (R17)."""
    findings = ctx.findings
    if not isinstance(quote, str) or not quote:
        findings.add("citation_quote", path, "Citation must retain an exact non-empty quote.")
        return
    normal = unicodedata.normalize("NFC", quote)
    if _visible_characters(normal) < MIN_QUOTE_CHARS:
        findings.add(
            "quote_too_short",
            path,
            f"A citation quote needs at least {MIN_QUOTE_CHARS} non-whitespace characters.",
        )
        return
    if not has_meaning(normal):
        findings.add(
            "text_not_meaningful",
            path,
            "A citation quote must contain at least one letter or digit.",
        )
        return
    if snap is None or not isinstance(snap.get("content"), str):
        return
    content = unicodedata.normalize("NFC", snap["content"])
    if normal not in content:
        findings.add(
            "quote_mismatch",
            path,
            "Citation quote must match a substring of the retained snapshot exactly.",
        )


def _check_status_sources(ctx: Context, status: object, kinds: set[str], path: str) -> None:
    findings = ctx.findings
    if status == "manufacturer_claim" and not ({"manufacturer", "manufacturer_catalog"} & kinds):
        findings.add(
            "manufacturer_status_source",
            f"{path}.citations",
            "manufacturer_claim must cite a manufacturer or manufacturer_catalog source.",
        )
    if status == "anecdotal" and "owner_anecdote" not in kinds:
        findings.add(
            "anecdote_status_source",
            f"{path}.citations",
            "anecdotal claims must cite an owner_anecdote source.",
        )
    if status == "owner_reported" and "owner_statement" not in kinds:
        findings.add(
            "owner_status_source",
            f"{path}.citations",
            "owner_reported claims must cite an owner_statement source.",
        )
    if status == "documented" and kinds and kinds <= MANUFACTURER_OR_OWNER_KINDS:
        findings.add(
            "evidence_laundering",
            f"{path}.status",
            "Manufacturer assertions and owner evidence cannot serve as the sole support "
            "for an independently documented claim.",
        )


def _check_origin_scope(
    ctx: Context, claim: dict[str, Any], status: object, scope: object, kinds: set[str], path: str
) -> None:
    predicate = claim.get("predicate", "")
    value = claim.get("value", "")
    statement = claim.get("statement")
    origin_assertion = any(
        isinstance(text, str) and any(term in text.lower() for term in ORIGIN_TERMS)
        for text in (predicate, value, statement)
    )
    if (
        scope == "owner_unit"
        and status != "unknown"
        and origin_assertion
        and "owner_statement" not in kinds
    ):
        ctx.findings.add(
            "owner_origin_scope",
            f"{path}.scope",
            "Company context and other-owner anecdotes cannot establish origin for this "
            "owner's unit; cite direct owner evidence.",
        )


def _check_premises(
    ctx: Context, claim: dict[str, Any], cid: object, status: object, path: str
) -> None:
    premise_ids = claim.get("premise_claim_ids")
    if not isinstance(premise_ids, list):
        ctx.findings.add(
            "premises_array", f"{path}.premise_claim_ids", "premise_claim_ids must be an array."
        )
        premise_ids = []
    check_refs(
        ctx.findings,
        "premise_claim_ids",
        premise_ids,
        ctx.maps["claims"],
        f"{path}.premise_claim_ids",
    )
    if isinstance(cid, str) and ctx.maps["claims"].get(cid) is claim:
        ctx.premises[cid] = [p for p in premise_ids if isinstance(p, str)]
    if status == "inferred" and not premise_ids:
        ctx.findings.add(
            "inference_without_premises",
            f"{path}.premise_claim_ids",
            "Inferences must identify at least one premise claim.",
        )


def _check_conflicts(ctx: Context, claim: dict[str, Any], cid: object, path: str) -> None:
    claim_map = ctx.maps["claims"]
    conflicts = claim.get("conflicts_with")
    if not isinstance(conflicts, list):
        ctx.findings.add(
            "conflicts_array", f"{path}.conflicts_with", "conflicts_with must be an array."
        )
        conflicts = []
    check_refs(ctx.findings, "conflicts_with", conflicts, claim_map, f"{path}.conflicts_with")
    if not isinstance(cid, str):
        return
    for j, other_id in enumerate(conflicts):
        other = claim_map.get(other_id) if isinstance(other_id, str) else None
        if other is None:
            continue
        other_conflicts = other.get("conflicts_with")
        if not (isinstance(other_conflicts, list) and cid in other_conflicts):
            ctx.findings.add(
                "conflict_not_reciprocal",
                f"{path}.conflicts_with[{j}]",
                "Conflict links must be reciprocal.",
            )


def check_claims(ctx: Context) -> None:
    findings = ctx.findings
    for i, claim in ctx.dict_items("claims"):
        path = f"$.claims[{i}]"
        cid = claim.get("id")
        _check_subject(ctx, claim, cid, path)
        for field_name in ("predicate", "value", "statement"):
            check_text(
                findings,
                f"{path}.{field_name}",
                claim.get(field_name),
                "claim_field",
                f"Claim {field_name} must be a non-empty string.",
            )
        status = claim.get("status")
        scope = claim.get("scope")
        if not is_member(status, STATUSES):
            findings.add(
                "claim_status", f"{path}.status", "Claim status is not recognized by the contract."
            )
        if not is_member(scope, SCOPES):
            findings.add(
                "claim_scope", f"{path}.scope", "Claim scope is not recognized by the contract."
            )
        citations = claim.get("citations")
        if not isinstance(citations, list):
            findings.add("citations_array", f"{path}.citations", "Citations must be an array.")
            citations = []
        kinds = _check_citations(ctx, citations, path)
        # An unknown can be a documented gap, but is also cited if sources were reviewed.
        if is_member(status, SOURCED_STATUSES) and not citations:
            findings.add(
                "claim_without_citation",
                f"{path}.citations",
                "Sourced claims require at least one citation.",
            )
        _check_status_sources(ctx, status, kinds, path)
        statement = claim.get("statement")
        if (
            status == "unknown"
            and isinstance(statement, str)
            and not any(term in statement.lower() for term in UNKNOWN_TERMS)
        ):
            findings.add(
                "unknown_certainty",
                f"{path}.statement",
                "Unknown claims must explicitly state uncertainty or that evidence is missing.",
            )
        _check_origin_scope(ctx, claim, status, scope, kinds, path)
        _check_premises(ctx, claim, cid, status, path)
        _check_conflicts(ctx, claim, cid, path)


def check_premise_cycles(ctx: Context) -> None:
    """One finding per strongly connected premise component, with one example cycle."""
    claims = ctx.maps["claims"]
    graph = {cid: [p for p in ctx.premises.get(cid, []) if p in claims] for cid in claims}
    position: dict[str, int] = {}
    for i, record in ctx.dict_items("claims"):
        if isinstance(record.get("id"), str):
            position.setdefault(record["id"], i)
    for component in strongly_connected(graph):
        if len(component) == 1 and component[0] not in graph[component[0]]:
            continue
        members = set(component)
        start = min(component, key=lambda cid: position.get(cid, 0))
        cycle = " -> ".join(example_cycle(start, members, graph))
        ctx.findings.add(
            "premise_cycle",
            f"$.claims[{position.get(start, 0)}]",
            f"Inference premise graph contains a cycle: {cycle}.",
        )


def check_edges(ctx: Context) -> None:
    findings = ctx.findings
    for i, edge in ctx.dict_items("edges"):
        path = f"$.edges[{i}]"
        for field_name in ("source", "target"):
            endpoint = edge.get(field_name)
            if not isinstance(endpoint, str) or endpoint not in ctx.maps["nodes"]:
                findings.add(
                    "edge_node",
                    f"{path}.{field_name}",
                    "Edge endpoints must reference existing nodes.",
                )
        edge_claim_ids = edge.get("claim_ids")
        if not isinstance(edge_claim_ids, list) or not edge_claim_ids:
            findings.add(
                "edge_claims",
                f"{path}.claim_ids",
                "Every relationship edge must link at least one supporting claim.",
            )
            edge_claim_ids = []
        check_refs(findings, "claim_ids", edge_claim_ids, ctx.maps["claims"], f"{path}.claim_ids")
        endpoints = ctx.edge_endpoints(edge)
        for j, claim_id in enumerate(edge_claim_ids):
            claim = ctx.maps["claims"].get(claim_id) if isinstance(claim_id, str) else None
            if claim is not None and not is_member(claim.get("subject_id"), endpoints):
                findings.add(
                    "edge_claim_subject",
                    f"{path}.claim_ids[{j}]",
                    "An edge may only link claims whose subject is one of its endpoint nodes.",
                )


def check_places_and_chapters(ctx: Context) -> None:
    findings = ctx.findings
    for name in ("places", "chapters"):
        for i, item in ctx.dict_items(name):
            path = f"$.{name}[{i}]"
            check_refs(
                findings, "node_ids", item.get("node_ids"), ctx.maps["nodes"], f"{path}.node_ids"
            )
            check_refs(
                findings,
                "claim_ids",
                item.get("claim_ids"),
                ctx.maps["claims"],
                f"{path}.claim_ids",
            )
            if name == "places":
                check_text(
                    findings,
                    f"{path}.label",
                    item.get("label"),
                    "text_not_meaningful",
                    "Place label must be non-empty text.",
                )
                _check_coordinates(ctx, item, path)
            else:
                check_text(
                    findings,
                    f"{path}.title",
                    item.get("title"),
                    "text_not_meaningful",
                    "Chapter title must be non-empty text.",
                )


def _check_coordinates(ctx: Context, place: dict[str, Any], path: str) -> None:
    for key, limit in (("lat", 90), ("lon", 180)):
        value = place.get(key)
        in_range = is_number(value) and -limit <= value <= limit
        if not in_range:
            ctx.findings.add(
                "place_coordinate",
                f"{path}.{key}",
                f"{key} must be a valid latitude/longitude number.",
            )


def check_gaps(ctx: Context) -> None:
    findings = ctx.findings
    for i, gap in ctx.dict_items("gaps"):
        path = f"$.gaps[{i}]"
        check_refs(findings, "node_ids", gap.get("node_ids"), ctx.maps["nodes"], f"{path}.node_ids")
        check_text(
            findings,
            f"{path}.title",
            gap.get("title"),
            "text_not_meaningful",
            "Gap title must be non-empty text.",
        )
        check_text(
            findings,
            f"{path}.description",
            gap.get("description"),
            "text_not_meaningful",
            "Gap description must be non-empty text.",
        )
