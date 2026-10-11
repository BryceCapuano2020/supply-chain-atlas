"""Schema 2.0 rules R1 to R13.

R1  schema_version is "2.0", "2.1" or "2.2"       schema_version_mismatch
R2  tier, status and scope agree; claim tier      claim_tier, tier_status_mismatch
R3  probable claim not pinned on actor/facility   probable_claim_on_firm
R4  node kind and chain_tier                      node_kind, bad_chain_tier
R5  place country is two uppercase letters        bad_country
R6  processes                                     process_*
R7  routes; tier is cited iff every claim is      route_*
R8  hero_node_ids                                 hero_nodes, hero_node_unknown, hero_node_kind
R9  illustration (asset is a plain file name)     illustration_*
R10 edge with any probable claim avoids           probable_edge_to_firm
    actor/facility
R11 every place lists an existing node            place_orphan
R12 every hero node has a part once parts exist   hero_without_part
R13 probable-only place is country or region      probable_place_precision
"""

from __future__ import annotations

import re
from typing import Any

from scv_validator.common import (
    check_text,
    is_country,
    is_id,
    is_int,
    is_member,
    is_number,
    non_empty_refs,
    resolved,
)
from scv_validator.context import Context
from scv_validator.vocab import (
    NODE_KINDS,
    PROBABLE_PRECISIONS,
    SCHEMA_VERSIONS,
    TIERS,
    TRANSPORT_MODES,
)

FIRM_KINDS = frozenset({"actor", "facility"})
ILLUSTRATED_KINDS = frozenset({"product", "component"})
CHAIN_TIERS_BY_KIND: dict[str, frozenset[int]] = {
    "product": frozenset({0}),
    "component": frozenset({1}),
    "material": frozenset({3}),
    "facility": frozenset({2, 3}),
    "actor": frozenset({0, 1, 2, 3}),
}
CHAIN_TIER_HINTS: dict[str, str] = {
    "product": "A product node must have chain_tier 0.",
    "component": "A component node must have chain_tier 1.",
    "material": "A material node must have chain_tier 3.",
    "facility": "A facility node must have chain_tier 2 or 3.",
    "actor": "An actor node must have chain_tier null or 0 to 3.",
}


def check_schema_version(ctx: Context) -> None:
    if not is_member(ctx.bundle.get("schema_version"), SCHEMA_VERSIONS):
        ctx.findings.add(
            "schema_version_mismatch",
            "$.schema_version",
            'schema_version must be "2.0", "2.1" or "2.2".',
        )


def check_claim_tiers(ctx: Context) -> None:
    """R2 and R3."""
    findings = ctx.findings
    for i, claim in ctx.dict_items("claims"):
        path = f"$.claims[{i}]"
        tier = claim.get("tier")
        if not is_member(tier, TIERS):
            findings.add("claim_tier", f"{path}.tier", "Claim tier must be 'cited' or 'probable'.")
        probable_tier = tier == "probable"
        industry_status = claim.get("status") == "industry_typical"
        industry_scope = claim.get("scope") == "industry_context"
        if not (probable_tier == industry_status == industry_scope):
            findings.add(
                "tier_status_mismatch",
                f"{path}.tier",
                "tier 'probable' must coincide with status 'industry_typical' "
                "and scope 'industry_context'.",
            )
        subject_id = claim.get("subject_id")
        subject = ctx.maps["nodes"].get(subject_id) if isinstance(subject_id, str) else None
        if probable_tier and subject is not None and is_member(subject.get("kind"), FIRM_KINDS):
            findings.add(
                "probable_claim_on_firm",
                f"{path}.subject_id",
                "Industry-level (probable) claims may not be pinned on a named firm or plant.",
            )


def _chain_tier_ok(kind: str, value: object) -> bool:
    if value is None:
        return kind == "actor"
    return is_int(value) and value in CHAIN_TIERS_BY_KIND[kind]


def check_nodes(ctx: Context) -> None:
    """R4."""
    for i, node in ctx.dict_items("nodes"):
        path = f"$.nodes[{i}]"
        kind = node.get("kind")
        if not is_member(kind, NODE_KINDS):
            ctx.findings.add(
                "node_kind", f"{path}.kind", "Node kind must be one of the five contract kinds."
            )
            continue
        if "chain_tier" not in node or not _chain_tier_ok(kind, node["chain_tier"]):
            ctx.findings.add("bad_chain_tier", f"{path}.chain_tier", CHAIN_TIER_HINTS[kind])


def check_countries(ctx: Context) -> None:
    """R5."""
    for i, place in ctx.dict_items("places"):
        country = place.get("country")
        if not is_country(country):
            ctx.findings.add(
                "bad_country",
                f"$.places[{i}].country",
                f"Place country {country!r} is not an ISO 3166-1 alpha-2 code in "
                "iso3166.json (R5). Use the code of the country the place is in, such as US.",
            )


def check_place_nodes(ctx: Context) -> None:
    """R11: each place lists at least one existing node."""
    nodes = ctx.maps["nodes"]
    for i, place in ctx.dict_items("places"):
        refs = place.get("node_ids")
        if not isinstance(refs, list) or not any(
            isinstance(ref, str) and ref in nodes for ref in refs
        ):
            ctx.findings.add(
                "place_orphan",
                f"$.places[{i}].node_ids",
                "Every place must list at least one existing node in node_ids.",
            )


def check_place_precision(ctx: Context) -> None:
    """R13: a place reached only by probable claims is pinned no finer than country or region.

    A place is reached by its own claim_ids, by processes and routes that name it, and by
    the claims those processes and routes carry.
    """
    claims = ctx.maps["claims"]
    reached: dict[str, set[str]] = {}

    def reach(place_id: object, claim_ids: object) -> None:
        if isinstance(place_id, str) and isinstance(claim_ids, list):
            reached.setdefault(place_id, set()).update(
                claim_id for claim_id in claim_ids if isinstance(claim_id, str)
            )

    for _, place in ctx.dict_items("places"):
        reach(place.get("id"), place.get("claim_ids"))
    for _, step in ctx.dict_items("processes"):
        reach(step.get("place_id"), step.get("claim_ids"))
    for _, leg in ctx.dict_items("routes"):
        for field_name in ("from_place_id", "to_place_id"):
            reach(leg.get(field_name), leg.get("claim_ids"))

    for i, place in ctx.dict_items("places"):
        place_id = place.get("id")
        claim_ids = reached.get(place_id, set()) if isinstance(place_id, str) else set()
        tiers = [claims[cid].get("tier") for cid in claim_ids if cid in claims]
        probable_only = bool(tiers) and all(tier == "probable" for tier in tiers)
        if probable_only and not is_member(place.get("precision"), PROBABLE_PRECISIONS):
            ctx.findings.add(
                "probable_place_precision",
                f"$.places[{i}].precision",
                "A place reached only by probable claims must have precision 'country' or "
                "'region'; industry-level statements may not be pinned to a city or site.",
            )


def check_processes(ctx: Context) -> None:
    """R6."""
    findings = ctx.findings
    seen_orders: set[tuple[str, int]] = set()
    for i, step in ctx.dict_items("processes"):
        path = f"$.processes[{i}]"
        node_id = step.get("node_id")
        if not (isinstance(node_id, str) and node_id in ctx.maps["nodes"]):
            findings.add(
                "process_node", f"{path}.node_id", "Process step must reference an existing node."
            )
        order = step.get("order")
        if not is_int(order) or order < 1:
            findings.add(
                "process_order", f"{path}.order", "Process order must be a positive integer."
            )
        elif isinstance(node_id, str):
            if (node_id, order) in seen_orders:
                findings.add(
                    "process_order_duplicate",
                    f"{path}.order",
                    f"Process order {order} is used more than once for node {node_id}.",
                )
            seen_orders.add((node_id, order))
        check_text(
            findings,
            f"{path}.title",
            step.get("title"),
            "text_not_meaningful",
            "Process title must be non-empty text.",
        )
        check_text(
            findings,
            f"{path}.summary",
            step.get("summary"),
            "text_not_meaningful",
            "Process summary must be non-empty text.",
        )
        non_empty_refs(
            findings,
            "process_claims",
            "claim_ids",
            step.get("claim_ids"),
            ctx.maps["claims"],
            f"{path}.claim_ids",
        )
        place_id = step.get("place_id")
        if place_id is not None and not (
            isinstance(place_id, str) and place_id in ctx.maps["places"]
        ):
            findings.add(
                "process_place",
                f"{path}.place_id",
                "Process place_id must be null or an existing place.",
            )


def check_routes(ctx: Context) -> None:
    """R7."""
    findings = ctx.findings
    places = ctx.maps["places"]
    for i, route in ctx.dict_items("routes"):
        path = f"$.routes[{i}]"
        endpoints: list[str] = []
        for field_name in ("from_place_id", "to_place_id"):
            place_id = route.get(field_name)
            if isinstance(place_id, str) and place_id in places:
                endpoints.append(place_id)
            else:
                findings.add(
                    "route_place",
                    f"{path}.{field_name}",
                    "Route places must reference existing places.",
                )
        if len(endpoints) == 2 and endpoints[0] == endpoints[1]:
            findings.add("route_places_equal", path, "A route must join two different places.")
        if not is_member(route.get("mode"), TRANSPORT_MODES):
            findings.add(
                "route_mode", f"{path}.mode", "Route mode is not recognized by the contract."
            )
        non_empty_refs(
            findings,
            "route_nodes",
            "node_ids",
            route.get("node_ids"),
            ctx.maps["nodes"],
            f"{path}.node_ids",
        )
        claim_ids = route.get("claim_ids")
        non_empty_refs(
            findings,
            "route_claims",
            "claim_ids",
            claim_ids,
            ctx.maps["claims"],
            f"{path}.claim_ids",
        )
        tier = route.get("tier")
        if not is_member(tier, TIERS):
            findings.add("route_tier", f"{path}.tier", "Route tier must be 'cited' or 'probable'.")
            continue
        if not isinstance(claim_ids, list):
            continue
        claims = resolved(claim_ids, ctx.maps["claims"])
        if not claims or not all(is_member(claim.get("tier"), TIERS) for claim in claims):
            continue
        expected = _route_expected_tier(claims)
        if tier != expected:
            findings.add(
                "route_tier_mismatch",
                f"{path}.tier",
                f"Route tier must be '{expected}': it is 'cited' only when every claim is cited.",
            )


def _route_expected_tier(claims: list[dict[str, Any]]) -> str:
    return "cited" if all(claim.get("tier") == "cited" for claim in claims) else "probable"


def check_hero(ctx: Context) -> None:
    """R8."""
    findings = ctx.findings
    hero = ctx.bundle.get("hero_node_ids")
    if not isinstance(hero, list) or not hero:
        findings.add(
            "hero_nodes",
            "$.hero_node_ids",
            "hero_node_ids must be a non-empty array of component node IDs.",
        )
        return
    for j, ref in enumerate(hero):
        node = ctx.maps["nodes"].get(ref) if isinstance(ref, str) else None
        if node is None:
            findings.add(
                "hero_node_unknown",
                f"$.hero_node_ids[{j}]",
                "Hero node must reference an existing node.",
            )
        elif node.get("kind") != "component":
            findings.add(
                "hero_node_kind", f"$.hero_node_ids[{j}]", "Hero nodes must be component nodes."
            )


# Letters, digits, dot, underscore and hyphen only: no path separators, query, fragment or
# percent-encoding, so the name means one file beside bundle.json.
ASSET_PATTERN = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,127}")


def _safe_asset(value: object) -> bool:
    return isinstance(value, str) and ASSET_PATTERN.fullmatch(value) is not None


def _valid_view_box(value: object) -> bool:
    return (
        isinstance(value, list) and len(value) == 2 and all(is_number(v) and v > 0 for v in value)
    )


def _valid_explode(value: object) -> bool:
    return isinstance(value, dict) and is_number(value.get("dx")) and is_number(value.get("dy"))


def check_illustration(ctx: Context) -> None:
    """R9."""
    findings = ctx.findings
    illustration = ctx.bundle.get("illustration")
    if not isinstance(illustration, dict):
        findings.add("illustration", "$.illustration", "illustration must be an object.")
        return
    if not _safe_asset(illustration.get("asset")):
        findings.add(
            "illustration_asset",
            "$.illustration.asset",
            "illustration.asset must be a bare file name with no path separators.",
        )
    if not _valid_view_box(illustration.get("view_box")):
        findings.add(
            "illustration_view_box",
            "$.illustration.view_box",
            "view_box must be two positive numbers.",
        )
    parts = illustration.get("parts")
    if not isinstance(parts, list):
        findings.add(
            "illustration_parts", "$.illustration.parts", "illustration.parts must be an array."
        )
        return
    seen_groups: set[str] = set()
    for j, part in enumerate(parts):
        path = f"$.illustration.parts[{j}]"
        if not isinstance(part, dict):
            findings.add("illustration_part", path, "Illustration part must be an object.")
            continue
        group_id = part.get("group_id")
        if not is_id(group_id):
            findings.add(
                "illustration_group_id",
                f"{path}.group_id",
                "Part group_id must be an SVG group ID.",
            )
        elif group_id in seen_groups:
            findings.add(
                "illustration_group_duplicate",
                f"{path}.group_id",
                f"Duplicate group_id: {group_id}.",
            )
        else:
            seen_groups.add(group_id)
        node_id = part.get("node_id")
        node = ctx.maps["nodes"].get(node_id) if isinstance(node_id, str) else None
        if node is None or not is_member(node.get("kind"), ILLUSTRATED_KINDS):
            findings.add(
                "illustration_part_node",
                f"{path}.node_id",
                "Illustration part must reference a product or component node.",
            )
        if not _valid_explode(part.get("explode")):
            findings.add(
                "illustration_explode",
                f"{path}.explode",
                "explode must be an object with numeric dx and dy.",
            )


def check_hero_parts(ctx: Context) -> None:
    """R12: once illustration parts are listed, every hero node has at least one part."""
    illustration = ctx.bundle.get("illustration")
    parts = illustration.get("parts") if isinstance(illustration, dict) else None
    hero = ctx.bundle.get("hero_node_ids")
    if not isinstance(parts, list) or not parts or not isinstance(hero, list):
        return
    placed = {
        part.get("node_id")
        for part in parts
        if isinstance(part, dict) and isinstance(part.get("node_id"), str)
    }
    for j, ref in enumerate(hero):
        if isinstance(ref, str) and ref not in placed:
            ctx.findings.add(
                "hero_without_part",
                f"$.hero_node_ids[{j}]",
                f"Hero node {ref} needs at least one illustration part.",
            )


def check_edge_tiers(ctx: Context) -> None:
    """R10: an edge with any probable claim may not join an actor or facility."""
    nodes = ctx.maps["nodes"]
    for i, edge in ctx.dict_items("edges"):
        claim_ids = edge.get("claim_ids")
        if not isinstance(claim_ids, list):
            continue
        claims = [
            ctx.maps["claims"][c]
            for c in claim_ids
            if isinstance(c, str) and c in ctx.maps["claims"]
        ]
        if not any(claim.get("tier") == "probable" for claim in claims):
            continue
        if any(
            is_member(nodes[endpoint].get("kind"), FIRM_KINDS)
            for endpoint in ctx.edge_endpoints(edge)
        ):
            ctx.findings.add(
                "probable_edge_to_firm",
                f"$.edges[{i}]",
                "An edge with any probable claim may not join an actor or facility.",
            )
