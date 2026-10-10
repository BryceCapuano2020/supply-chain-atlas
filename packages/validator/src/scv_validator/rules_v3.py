"""Schema 2.0 rules R14 to R16 and R19: evidence kinds, lines, premises and the edge graph.

R14  cited_claim_industry_only   industry or statistics sources only means probable
R15a node_claim_subject          a node lists only claims whose subject is that node
R15b probable_claim_on_firm_via  probable claims stay off actors and facilities through
                                 processes, routes and places
R16a unknown_claim_on_line       an unknown claim supports no edge or route
R16b inferred_from_probable      no probable claim anywhere in an inference's premise chain
R19a edge_self                   an edge joins two different nodes
R19b edge_cycle                  the edge graph (excluding context edges) is acyclic
R19c claim_self_conflict         a claim does not list itself in conflicts_with
"""

from __future__ import annotations

from typing import Any

from scv_validator.common import is_member
from scv_validator.context import Context
from scv_validator.graph import example_cycle, strongly_connected
from scv_validator.rules_v2 import FIRM_KINDS

# Sources whose statements are industry or statistical, never a fact about one product (R14).
INDUSTRY_KINDS = frozenset(
    {"industry_reporting", "industry_data", "trade_statistics", "government_data"}
)
CONTEXT_SUFFIXES = ("_context", "_context_only")


def _is_probable(claim: dict[str, Any]) -> bool:
    return claim.get("tier") == "probable"


def check_industry_citations(ctx: Context) -> None:
    """R14: a claim whose resolved citations all come from industry kinds must be probable."""
    sources = ctx.maps["sources"]
    for i, claim in ctx.dict_items("claims"):
        citations = claim.get("citations")
        if not isinstance(citations, list):
            continue
        industry: list[bool] = []
        for citation in citations:
            source_id = citation.get("source_id") if isinstance(citation, dict) else None
            source = sources.get(source_id) if isinstance(source_id, str) else None
            if source is not None:
                industry.append(is_member(source.get("kind"), INDUSTRY_KINDS))
        if industry and all(industry) and claim.get("tier") != "probable":
            ctx.findings.add(
                "cited_claim_industry_only",
                f"$.claims[{i}].tier",
                "Every citation of this claim is an industry or statistics source, so the "
                "claim must be tier 'probable'.",
            )


def check_node_claim_subjects(ctx: Context) -> None:
    """R15a: every claim a node lists is about that node."""
    claims = ctx.maps["claims"]
    for i, node in ctx.dict_items("nodes"):
        refs = node.get("claim_ids")
        if not isinstance(refs, list):
            continue
        for j, ref in enumerate(refs):
            claim = claims.get(ref) if isinstance(ref, str) else None
            if claim is not None and claim.get("subject_id") != node.get("id"):
                ctx.findings.add(
                    "node_claim_subject",
                    f"$.nodes[{i}].claim_ids[{j}]",
                    "A node may list only claims whose subject_id is that node.",
                )


def _is_firm(ctx: Context, node_id: object) -> bool:
    node = ctx.maps["nodes"].get(node_id) if isinstance(node_id, str) else None
    return node is not None and is_member(node.get("kind"), FIRM_KINDS)


def _flag_probable_refs(ctx: Context, path: str, refs: object) -> None:
    if not isinstance(refs, list):
        return
    for j, ref in enumerate(refs):
        claim = ctx.maps["claims"].get(ref) if isinstance(ref, str) else None
        if claim is not None and _is_probable(claim):
            ctx.findings.add(
                "probable_claim_on_firm_via",
                f"{path}[{j}]",
                "A probable claim may not be referenced through an actor or facility.",
            )


def check_probable_via_firms(ctx: Context) -> None:
    """R15b: processes, routes and places may not carry probable claims into a firm."""
    for i, step in ctx.dict_items("processes"):
        if _is_firm(ctx, step.get("node_id")):
            _flag_probable_refs(ctx, f"$.processes[{i}].claim_ids", step.get("claim_ids"))
    for i, leg in ctx.dict_items("routes"):
        node_ids = leg.get("node_ids")
        if isinstance(node_ids, list) and any(_is_firm(ctx, ref) for ref in node_ids):
            _flag_probable_refs(ctx, f"$.routes[{i}].claim_ids", leg.get("claim_ids"))
    for i, place in ctx.dict_items("places"):
        node_ids = place.get("node_ids")
        if isinstance(node_ids, list) and any(_is_firm(ctx, ref) for ref in node_ids):
            _flag_probable_refs(ctx, f"$.places[{i}].claim_ids", place.get("claim_ids"))


def check_unknown_on_lines(ctx: Context) -> None:
    """R16a: an unknown claim is a gap, so it cannot support an edge or a route."""
    claims = ctx.maps["claims"]
    for name in ("edges", "routes"):
        for i, record in ctx.dict_items(name):
            refs = record.get("claim_ids")
            if not isinstance(refs, list):
                continue
            for j, ref in enumerate(refs):
                claim = claims.get(ref) if isinstance(ref, str) else None
                if claim is not None and claim.get("status") == "unknown":
                    ctx.findings.add(
                        "unknown_claim_on_line",
                        f"$.{name}[{i}].claim_ids[{j}]",
                        "An unknown claim is a gap and may not support an edge or route.",
                    )


def check_inferred_premises(ctx: Context) -> None:
    """R16b: no inferred claim has a probable claim anywhere in its premise chain.

    Components are processed successors-first. A component with a cycle reaches every one of
    its members, so a probable member taints the whole component.
    """
    claims = ctx.maps["claims"]
    graph = {cid: [p for p in ctx.premises.get(cid, []) if p in claims] for cid in claims}
    components = strongly_connected(graph)
    component_of: dict[str, int] = {}
    for k, component in enumerate(components):
        for member in component:
            component_of[member] = k
    tainted = [False] * len(components)
    for k, component in enumerate(components):
        is_cycle = len(component) > 1 or component[0] in graph[component[0]]
        hit = is_cycle and any(_is_probable(claims[m]) for m in component)
        for member in component:
            for premise in graph[member]:
                other = component_of[premise]
                if other != k and (_is_probable(claims[premise]) or tainted[other]):
                    hit = True
        tainted[k] = hit
    for i, claim in ctx.dict_items("claims"):
        cid = claim.get("id")
        if (
            isinstance(cid, str)
            and ctx.maps["claims"].get(cid) is claim
            and claim.get("status") == "inferred"
            and tainted[component_of[cid]]
        ):
            ctx.findings.add(
                "inferred_from_probable",
                f"$.claims[{i}].premise_claim_ids",
                "An inference may not rest on a probable claim, directly or through its premises.",
            )


def check_edge_self(ctx: Context) -> None:
    """R19a."""
    for i, edge in ctx.dict_items("edges"):
        source = edge.get("source")
        if isinstance(source, str) and source == edge.get("target"):
            ctx.findings.add(
                "edge_self",
                f"$.edges[{i}]",
                "An edge must join two different nodes.",
            )


def _is_context_edge(edge: dict[str, Any]) -> bool:
    relationship = edge.get("relationship")
    return isinstance(relationship, str) and relationship.endswith(CONTEXT_SUFFIXES)


def check_edge_cycles(ctx: Context) -> None:
    """R19b: one finding per cyclic component of the supply graph, with one example cycle."""
    nodes = ctx.maps["nodes"]
    graph: dict[str, list[str]] = {node_id: [] for node_id in nodes}
    first_edge: dict[tuple[str, str], int] = {}
    for i, edge in ctx.dict_items("edges"):
        source, target = edge.get("source"), edge.get("target")
        if not (isinstance(source, str) and isinstance(target, str)):
            continue
        if source == target or source not in nodes or target not in nodes or _is_context_edge(edge):
            continue
        graph[source].append(target)
        first_edge.setdefault((source, target), i)
    for component in strongly_connected(graph):
        if len(component) < 2:
            continue
        start = min(component)
        cycle = example_cycle(start, set(component), graph)
        index = first_edge[(cycle[0], cycle[1])]
        ctx.findings.add(
            "edge_cycle",
            f"$.edges[{index}]",
            f"Edges form a cycle: {' -> '.join(cycle)}. Supply edges must not loop back.",
        )


def check_claim_self_conflicts(ctx: Context) -> None:
    """R19c."""
    for i, claim in ctx.dict_items("claims"):
        conflicts = claim.get("conflicts_with")
        if isinstance(conflicts, list) and claim.get("id") in conflicts:
            ctx.findings.add(
                "claim_self_conflict",
                f"$.claims[{i}].conflicts_with",
                "A claim may not conflict with itself.",
            )
