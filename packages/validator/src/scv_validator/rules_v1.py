"""Source-linkage rules carried over from the v1 gate (backend/integrity.py).

Every rule here still applies to schema 2.0 bundles. The v2 rules in rules_v2 add
to these and do not relax any of them.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

from scv_validator.common import (
    check_refs,
    is_id,
    is_member,
    is_number,
    is_text,
    safe_url,
    valid_timestamp,
)
from scv_validator.context import Context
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
        if not is_text(bundle.get(key)):
            ctx.findings.add("required_string", f"$.{key}", f"{key} must be a non-empty string.")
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
        if not is_text(source.get("title")):
            findings.add(
                "source_title", f"{path}.title", "Source title must be a non-empty string."
            )
        if not is_text(source.get("publisher")):
            findings.add(
                "source_publisher",
                f"{path}.publisher",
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
        if not is_text(snapshot.get("capture_method")):
            findings.add(
                "capture_method", f"{path}.capture_method", "Capture method must be stated."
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
        if not is_text(citation.get("locator")):
            findings.add(
                "citation_locator",
                f"{cpath}.locator",
                "Citation must identify the evidence location.",
            )
        quote = citation.get("quote")
        if not isinstance(quote, str) or not quote:
            findings.add(
                "citation_quote", f"{cpath}.quote", "Citation must retain an exact non-empty quote."
            )
        elif (
            snap is not None
            and isinstance(snap.get("content"), str)
            and quote not in snap["content"]
        ):
            findings.add(
                "quote_mismatch",
                f"{cpath}.quote",
                "Citation quote must match a substring of the retained snapshot exactly.",
            )
    return kinds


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
            if not is_text(claim.get(field_name)):
                findings.add(
                    "claim_field",
                    f"{path}.{field_name}",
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
    """Iterative DFS over premise links. Cycles invalidate provenance reasoning."""
    claims = ctx.maps["claims"]
    state: dict[str, int] = {}  # 1 while on the DFS stack, 2 once finished
    reported: set[str] = set()
    for root in claims:
        if root in state:
            continue
        state[root] = 1
        stack: list[tuple[str, Iterator[str]]] = [(root, iter(ctx.premises.get(root, [])))]
        while stack:
            node, parents = stack[-1]
            descend: str | None = None
            for parent in parents:
                if parent not in claims:
                    continue
                mark = state.get(parent, 0)
                if mark == 1:
                    cycle = " -> ".join([name for name, _ in stack] + [parent])
                    if cycle not in reported:
                        reported.add(cycle)
                        ctx.findings.add(
                            "premise_cycle",
                            "$.claims",
                            f"Inference premise graph contains a cycle: {cycle}.",
                        )
                elif mark == 0:
                    descend = parent
                    break
            if descend is None:
                state[node] = 2
                stack.pop()
            else:
                state[descend] = 1
                stack.append((descend, iter(ctx.premises.get(descend, []))))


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
                _check_coordinates(ctx, item, path)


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
        check_refs(
            findings, "node_ids", gap.get("node_ids"), ctx.maps["nodes"], f"$.gaps[{i}].node_ids"
        )
        if "claim_ids" in gap:
            check_refs(
                findings,
                "claim_ids",
                gap["claim_ids"],
                ctx.maps["claims"],
                f"$.gaps[{i}].claim_ids",
            )
