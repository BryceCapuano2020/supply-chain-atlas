"""Schema 2.1 rules N1 to N7: the catalog fields, lead claims, hero leads and journey titles.

A 2.0 bundle carries none of these fields (R18 rejects them). A 2.1 or 2.2 bundle must carry number,
category, summary and revised_at. The rules here run only on those bundles.

N1  number is a positive integer, at most 9999  item_number
N2  summary is 20 to 160 characters, one sentence summary_length, summary_sentence
N3  category is 1 to 40 characters                category_length
N4  revised_at is not earlier than researched_at  revised_before_researched
N5  lead_claim_ids: at most 3, unique, each names  lead_claims_array, lead_claims_limit,
    a claim about the node or an upstream node,    lead_claims_duplicate, lead_claim_unknown,
    attached to the node or to its supply chain,   lead_claim_subject, lead_claim_unknown_status,
    and not unknown                                lead_claim_unattached
N6  every hero node has at least one lead claim   hero_without_lead
N7  journey has two titles of at most 60 characters journey_shape, journey_title_length
"""

from __future__ import annotations

from typing import Any

from scv_validator.common import has_meaning, is_int, is_member, parse_timestamp
from scv_validator.context import Context
from scv_validator.rules_v3 import CONTEXT_SUFFIXES
from scv_validator.sentence import is_one_sentence
from scv_validator.vocab import (
    CATALOG_VERSIONS,
    CATEGORY_MAX_CHARS,
    JOURNEY_KEYS,
    JOURNEY_TITLE_MAX_CHARS,
    LEAD_CLAIMS_MAX,
    NUMBER_MAX,
    SUMMARY_MAX_CHARS,
    SUMMARY_MIN_CHARS,
)

__all__ = ["is_one_sentence"]


def _is_catalog(ctx: Context) -> bool:
    return is_member(ctx.bundle.get("schema_version"), CATALOG_VERSIONS)


def _check_summary(ctx: Context, summary: object) -> None:
    findings = ctx.findings
    if not isinstance(summary, str) or not (SUMMARY_MIN_CHARS <= len(summary) <= SUMMARY_MAX_CHARS):
        findings.add(
            "summary_length",
            "$.summary",
            f"summary must be {SUMMARY_MIN_CHARS} to {SUMMARY_MAX_CHARS} characters.",
        )
    elif not has_meaning(summary):
        findings.add(
            "text_not_meaningful",
            "$.summary",
            "summary must contain at least one letter or digit.",
        )
    elif not is_one_sentence(summary):
        findings.add(
            "summary_sentence",
            "$.summary",
            "summary must be exactly one sentence: one line, ending in a full stop, with no "
            "ellipsis and no sentence break inside.",
        )


def _check_category(ctx: Context, category: object) -> None:
    if not isinstance(category, str) or not (1 <= len(category) <= CATEGORY_MAX_CHARS):
        ctx.findings.add(
            "category_length",
            "$.category",
            f"category must be 1 to {CATEGORY_MAX_CHARS} characters.",
        )
    elif not has_meaning(category):
        ctx.findings.add(
            "text_not_meaningful",
            "$.category",
            "category must contain at least one letter or digit.",
        )


def _check_journey(ctx: Context, journey: object) -> None:
    findings = ctx.findings
    if not isinstance(journey, dict) or not set(JOURNEY_KEYS) <= set(journey):
        findings.add(
            "journey_shape",
            "$.journey",
            "journey must be an object with explode_title and overview_title.",
        )
        return
    for key in sorted(JOURNEY_KEYS):
        title = journey[key]
        path = f"$.journey.{key}"
        if not isinstance(title, str) or not title or len(title) > JOURNEY_TITLE_MAX_CHARS:
            findings.add(
                "journey_title_length",
                path,
                f"journey titles must be 1 to {JOURNEY_TITLE_MAX_CHARS} characters.",
            )
        elif not has_meaning(title):
            findings.add(
                "text_not_meaningful",
                path,
                "a journey title must contain at least one letter or digit.",
            )


def check_item_fields(ctx: Context) -> None:
    """N1 to N4 and N7: the catalog number, summary, category, revision time and journey titles."""
    if not _is_catalog(ctx):
        return
    bundle = ctx.bundle
    number = bundle.get("number")
    if not (is_int(number) and 1 <= number <= NUMBER_MAX):
        ctx.findings.add(
            "item_number",
            "$.number",
            f"number must be a positive integer, at most {NUMBER_MAX}: the item's catalog number.",
        )
    _check_summary(ctx, bundle.get("summary"))
    _check_category(ctx, bundle.get("category"))

    revised = parse_timestamp(bundle.get("revised_at"))
    researched = parse_timestamp(bundle.get("researched_at"))
    if revised is None:
        ctx.findings.add(
            "invalid_timestamp",
            "$.revised_at",
            "revised_at must be ISO-8601 with a timezone.",
        )
    elif researched is not None and revised < researched:
        ctx.findings.add(
            "revised_before_researched",
            "$.revised_at",
            "revised_at may not be earlier than researched_at.",
        )

    if "journey" in bundle:
        _check_journey(ctx, bundle["journey"])


def _supply_parents(ctx: Context) -> dict[str, list[str]]:
    """Each node's direct upstream nodes, through every edge except context edges (E3)."""
    parents: dict[str, list[str]] = {}
    for _, edge in ctx.dict_items("edges"):
        source, target = edge.get("source"), edge.get("target")
        relationship = edge.get("relationship")
        if not (isinstance(source, str) and isinstance(target, str)):
            continue
        if isinstance(relationship, str) and relationship.endswith(CONTEXT_SUFFIXES):
            continue
        parents.setdefault(target, []).append(source)
    return parents


def _upstream(node_id: str, parents: dict[str, list[str]]) -> set[str]:
    """Every node upstream of node_id, cycle-safe, never including node_id."""
    found: set[str] = set()
    queue = [node_id]
    for current in queue:
        for parent in parents.get(current, []):
            if parent != node_id and parent not in found:
                found.add(parent)
                queue.append(parent)
    return found


def _ids(value: object) -> list[str]:
    return [ref for ref in value if isinstance(ref, str)] if isinstance(value, list) else []


def _attached_to_chain(ctx: Context, chain: set[str]) -> set[str]:
    """Claims that a supply edge, a process or a chapter involving the chain names (E3 excluded).

    A supply edge involves the chain when either endpoint is in it. A process involves it through
    its node, and a chapter through any of its nodes. A claim named only by context edges is not
    attached, so it cannot lead.
    """
    attached: set[str] = set()
    for _, edge in ctx.dict_items("edges"):
        relationship = edge.get("relationship")
        if isinstance(relationship, str) and relationship.endswith(CONTEXT_SUFFIXES):
            continue
        ends = [edge.get("source"), edge.get("target")]
        if any(isinstance(end, str) and end in chain for end in ends):
            attached.update(_ids(edge.get("claim_ids")))
    for _, step in ctx.dict_items("processes"):
        node_id = step.get("node_id")
        if isinstance(node_id, str) and node_id in chain:
            attached.update(_ids(step.get("claim_ids")))
    for _, chapter in ctx.dict_items("chapters"):
        if any(ref in chain for ref in _ids(chapter.get("node_ids"))):
            attached.update(_ids(chapter.get("claim_ids")))
    return attached


def _lead_refs_ok(ctx: Context, path: str, refs: Any) -> bool:
    findings = ctx.findings
    if not isinstance(refs, list) or not all(isinstance(ref, str) for ref in refs):
        findings.add(
            "lead_claims_array",
            path,
            "lead_claim_ids must be an array of claim ids.",
        )
        return False
    if len(refs) > LEAD_CLAIMS_MAX:
        findings.add(
            "lead_claims_limit",
            path,
            f"a node may have at most {LEAD_CLAIMS_MAX} lead claims.",
        )
    if len(set(refs)) != len(refs):
        findings.add("lead_claims_duplicate", path, "lead_claim_ids may not repeat a claim.")
    return True


def check_lead_claims(ctx: Context) -> None:
    """N5: each lead claim resolves, is about its node or an upstream node, is not unknown, and
    for an upstream claim is attached to a supply edge, process or chapter of the node's chain.
    """
    if not _is_catalog(ctx):
        return
    claims = ctx.maps["claims"]
    parents = _supply_parents(ctx)
    for i, node in ctx.dict_items("nodes"):
        if "lead_claim_ids" not in node:
            continue
        path = f"$.nodes[{i}].lead_claim_ids"
        refs = node["lead_claim_ids"]
        if not _lead_refs_ok(ctx, path, refs):
            continue
        node_id = node.get("id")
        reach = _upstream(node_id, parents) if isinstance(node_id, str) else set()
        chain = reach | ({node_id} if isinstance(node_id, str) else set())
        attached = _attached_to_chain(ctx, chain)
        for j, ref in enumerate(refs):
            claim = claims.get(ref)
            if claim is None:
                ctx.findings.add(
                    "lead_claim_unknown",
                    f"{path}[{j}]",
                    "A lead claim must name an existing claim.",
                )
                continue
            subject = claim.get("subject_id")
            about_node = subject == node_id or (isinstance(subject, str) and subject in reach)
            if not about_node:
                ctx.findings.add(
                    "lead_claim_subject",
                    f"{path}[{j}]",
                    "A lead claim must be about its node or a node in its supply chain.",
                )
            elif subject != node_id and ref not in attached:
                ctx.findings.add(
                    "lead_claim_unattached",
                    f"{path}[{j}]",
                    "A lead claim about an upstream node must be named by a supply edge, a "
                    "process or a chapter of this node's chain; context edges do not count.",
                )
            if claim.get("status") == "unknown":
                ctx.findings.add(
                    "lead_claim_unknown_status",
                    f"{path}[{j}]",
                    "A lead claim may not have status unknown.",
                )


def check_hero_leads(ctx: Context) -> None:
    """N6: once a catalog bundle names its hero parts, each one has at least one lead claim."""
    if not _is_catalog(ctx):
        return
    hero = ctx.bundle.get("hero_node_ids")
    if not isinstance(hero, list):
        return
    nodes = ctx.maps["nodes"]
    for j, ref in enumerate(hero):
        node = nodes.get(ref) if isinstance(ref, str) else None
        if node is None:
            continue
        leads = node.get("lead_claim_ids")
        if not isinstance(leads, list) or not leads:
            ctx.findings.add(
                "hero_without_lead",
                f"$.hero_node_ids[{j}]",
                f"Hero node {ref} needs at least one lead claim in lead_claim_ids.",
            )
