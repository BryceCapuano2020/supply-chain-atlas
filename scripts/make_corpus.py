#!/usr/bin/env python3
"""Write the parity corpus: small mutations of the test kettle, each with its expected findings.

Every case is a directory under packages/validator/tests/corpus/<case>/ holding two files:

- bundle.json: the test kettle (apps/web/src/test/fixtures/test-kettle.bundle.json) with one change,
  written compactly so a reader can see the whole bundle the gate and the app both read;
- expected.json: the verdict and the error codes the gate must report, written here by hand from the
  rules. The Python test asserts the gate reports exactly these codes; the TypeScript test asserts
  that zod and validateBundle reach the same accept or reject verdict (except the codes in
  GATE_ONLY_CODES, which the app cannot check: see docs/CONTRACT.md, parity).

The corpus is a pure function of the fixture and this file: running the script twice writes the same
bytes. It deletes the old corpus first, so a removed case does not linger.

Usage (from the repository root): python3 scripts/make_corpus.py
"""

from __future__ import annotations

import copy
import hashlib
import json
import shutil
import sys
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[1]
BASE = REPO / "apps" / "web" / "src" / "test" / "fixtures" / "test-kettle.bundle.json"
CORPUS = REPO / "packages" / "validator" / "tests" / "corpus"
# Codes the app cannot check: SHA-256 is asynchronous in the browser, so only the gate
# recomputes it. The app checks that a snapshot holds the quote.
GATE_ONLY_CODES = ("snapshot_hash_mismatch",)

Bundle = dict[str, Any]
Mutation = Callable[[Bundle], object]


@dataclass(frozen=True)
class Case:
    name: str
    description: str
    codes: tuple[str, ...]
    mutate: Mutation
    # The file's text, when the case is not a bundle object (a list, for example).
    raw: str | None = None


def noop(_: Bundle) -> object:
    return None


def by_id(items: list[Any], record_id: str) -> dict[str, Any]:
    for item in items:
        if item.get("id") == record_id:
            return dict(item)
    raise KeyError(record_id)


def at(b: Bundle, collection: str, record_id: str) -> dict[str, Any]:
    """The record itself (not a copy) in a collection, found by id."""
    for item in b[collection]:
        if item.get("id") == record_id:
            found: dict[str, Any] = item
            return found
    raise KeyError(f"{collection}/{record_id}")


def claim(b: Bundle, claim_id: str) -> dict[str, Any]:
    record: dict[str, Any] = at(b, "claims", claim_id)
    return record


def node(b: Bundle, node_id: str) -> dict[str, Any]:
    return at(b, "nodes", node_id)


def edge(b: Bundle, edge_id: str) -> dict[str, Any]:
    return at(b, "edges", edge_id)


def place(b: Bundle, place_id: str) -> dict[str, Any]:
    return at(b, "places", place_id)


def snapshot(b: Bundle, snapshot_id: str) -> dict[str, Any]:
    return at(b, "snapshots", snapshot_id)


def source(b: Bundle, source_id: str) -> dict[str, Any]:
    return at(b, "sources", source_id)


def grow_snapshot(b: Bundle) -> object:
    """The shop snapshot, padded past the 20,000-character limit, keeping every original quote."""
    original = snapshot(b, "snap-shop")["content"]
    content = original + "x" * (20001 - len(original))
    return snapshot(b, "snap-shop").update(content=content, sha256=sha(content))


def sha(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def new_claim(
    claim_id: str,
    subject: str,
    *,
    status: str = "documented",
    scope: str = "published_build",
    tier: str = "cited",
    source_id: str = "src-shop",
    snapshot_id: str = "snap-shop",
    quote: str = "Body: moulded plastic",
    premises: list[str] | None = None,
    predicate: str = "listed_part",
    value: str = "value",
) -> dict[str, Any]:
    return {
        "id": claim_id,
        "subject_id": subject,
        "predicate": predicate,
        "value": value,
        "statement": f"Statement for {claim_id}.",
        "status": status,
        "scope": scope,
        "tier": tier,
        "citations": [
            {
                "source_id": source_id,
                "snapshot_id": snapshot_id,
                "locator": "Listing, body row",
                "quote": quote,
            }
        ],
        "premise_claim_ids": list(premises or []),
        "conflicts_with": [],
    }


def add_claim(b: Bundle, record: dict[str, Any], owner: str) -> object:
    b["claims"].append(record)
    node(b, owner)["claim_ids"].append(record["id"])
    return None


def set_status(record_id: str, status: str, statement: str | None = None) -> Mutation:
    def mutate(b: Bundle) -> None:
        record = claim(b, record_id)
        record["status"] = status
        if statement is not None:
            record["statement"] = statement

    return mutate


def set_field(collection: str, record_id: str, field: str, value: Any) -> Mutation:
    def mutate(b: Bundle) -> None:
        at(b, collection, record_id)[field] = value

    return mutate


def delete_field(collection: str, record_id: str, field: str) -> Mutation:
    def mutate(b: Bundle) -> None:
        at(b, collection, record_id).pop(field, None)

    return mutate


def seq(*mutations: Mutation) -> Mutation:
    def mutate(b: Bundle) -> None:
        for step in mutations:
            step(b)

    return mutate


def long_text(length: int, tail: str = "") -> str:
    return ("A" * length)[: max(0, length - len(tail))] + tail


# ---- the cases ------------------------------------------------------------------------------

CASES: list[Case] = []


def case(name: str, description: str, codes: tuple[str, ...] = (), mutate: Mutation = noop) -> None:
    CASES.append(Case(name, description, codes, mutate))


def case_raw(name: str, description: str, codes: tuple[str, ...], text: str) -> None:
    CASES.append(Case(name, description, codes, noop, text))


# Bundle keys and schema versions.
case("valid", "the test kettle, unchanged: the baseline every mutation starts from")
case(
    "schema-2-0-without-catalog-fields",
    "a schema 2.0 bundle without the catalog fields, leads or registry ids is valid",
    (),
    seq(
        lambda b: b.update(schema_version="2.0"),
        lambda b: [
            b.pop(k, None) for k in ("number", "category", "summary", "revised_at", "journey")
        ],
        lambda b: [n.pop("lead_claim_ids", None) for n in b["nodes"]],
        lambda b: [
            n.pop(k, None)
            for n in b["nodes"]
            for k in ("registry_id", "place_registry_id", "registry", "registry_reason")
        ],
        lambda b: [
            p.pop(k, None)
            for p in b["places"]
            for k in ("registry_id", "registry", "registry_reason")
        ],
    ),
)
case(
    "schema-2-0-with-catalog-fields",
    "a schema 2.0 bundle that still carries the 2.1 fields is refused as unknown fields",
    ("unknown_field",),
    lambda b: b.update(schema_version="2.0"),
)
case(
    "schema-2-1-with-registry-ids",
    "a schema 2.1 bundle that names registry ids is refused: the registry is 2.2",
    ("unknown_field",),
    lambda b: b.update(schema_version="2.1"),
)
case(
    "schema-2-3",
    "a schema version this reader does not know",
    ("schema_version_mismatch",),
    lambda b: b.update(schema_version="2.3"),
)
case("unknown-top-key", "an unknown top-level key", ("unknown_field",), lambda b: b.update(foo=1))
case(
    "unknown-node-key",
    "an unknown key on a node",
    ("unknown_field",),
    lambda b: node(b, "body").update(extra=1),
)
case(
    "unknown-journey-key",
    "an unknown key in journey",
    ("unknown_field",),
    lambda b: b["journey"].update(extra="x"),
)
case(
    "missing-revised-at",
    "a schema 2.2 bundle without revised_at",
    ("invalid_timestamp",),
    lambda b: b.pop("revised_at"),
)

# The catalog number (N1, A1).
case(
    "number-zero",
    "number 0 is not a catalog number",
    ("item_number",),
    lambda b: b.update(number=0),
)
case("number-one", "number 1 is the first catalog number", (), lambda b: b.update(number=1))
case(
    "number-9999",
    "number 9999 is the largest catalog number the contract allows",
    (),
    lambda b: b.update(number=9999),
)
case(
    "number-10000",
    "number 10000 is one above the bound",
    ("item_number",),
    lambda b: b.update(number=10000),
)
case(
    "number-float-1-0",
    "number 1.0 is a float, not an integer",
    ("item_number",),
    lambda b: b.update(number=1.0),
)
case(
    "number-float-1000-0",
    "number 1000.0 is a float",
    ("item_number",),
    lambda b: b.update(number=1000.0),
)
case(
    "number-huge",
    "number 10**30 passed the gate and broke the catalogue (review M2)",
    ("item_number",),
    lambda b: b.update(number=10**30),
)
case("number-string", "number as text", ("item_number",), lambda b: b.update(number="1"))
case("number-true", "number as a boolean", ("item_number",), lambda b: b.update(number=True))
case("number-missing", "no number at all", ("item_number",), lambda b: b.pop("number"))

# The one-sentence summary (N2, A2).
SUMMARY_OK = "A fictional electric kettle used only as a test fixture, with two hero parts."
case(
    "summary-one-sentence",
    "a plain one-sentence summary",
    (),
    lambda b: b.update(summary=SUMMARY_OK),
)
case(
    "summary-no-space-before-uppercase",
    "a full stop followed by an uppercase letter with no space (review M3)",
    ("summary_sentence",),
    lambda b: b.update(
        summary="Seven plants could make the derailleur.Which factory made the frame is not known."
    ),
)
case(
    "summary-ellipsis-joined",
    "an ellipsis joined to the next word (review M3)",
    ("summary_sentence",),
    lambda b: b.update(summary="Parts were traced...and two lines are open."),
)
case(
    "summary-ellipsis-character",
    "the single-character ellipsis",
    ("summary_sentence",),
    lambda b: b.update(summary="Parts were traced…and two lines are open."),
)
case(
    "summary-vs-abbreviation",
    "vs. is an abbreviation, not a break (review false positive)",
    (),
    lambda b: b.update(summary="Made by Acme vs. Beta in Taiwan, traced for the owner."),
)
case(
    "summary-two-sentences-with-quote",
    "a quotation mark does not hide a break",
    ("summary_sentence",),
    lambda b: b.update(summary='One fact. "Two" facts here, all traced.'),
)
case(
    "summary-no-terminal-punctuation",
    "no full stop at the end",
    ("summary_sentence",),
    lambda b: b.update(summary="A fictional kettle used only as a test fixture"),
)
case(
    "summary-ends-with-question",
    "a question mark does not end a summary",
    ("summary_sentence",),
    lambda b: b.update(summary="Is this fictional kettle used only as a test fixture?"),
)
case(
    "summary-line-break",
    "a line break inside the summary",
    (
        "display_control",
        "summary_sentence",
    ),
    lambda b: b.update(summary="A fictional kettle used only.\nSecond line is here."),
)
case(
    "summary-too-short",
    "a summary under 20 characters",
    ("summary_length",),
    lambda b: b.update(summary="Short summary."),
)
case(
    "summary-160",
    "a summary of exactly 160 characters",
    (),
    lambda b: b.update(summary=long_text(160, ".")),
)
case(
    "summary-161",
    "a summary of 161 characters",
    ("summary_length",),
    lambda b: b.update(summary=long_text(161, ".")),
)
case(
    "summary-only-dots",
    "a summary with no letter or digit",
    ("text_not_meaningful",),
    lambda b: b.update(summary="...................."),
)
case(
    "summary-astral-characters",
    "twenty emoji and a full stop: no letter or digit",
    ("text_not_meaningful",),
    lambda b: b.update(summary="\U0001f600" * 20 + "."),
)
case(
    "summary-semicolon",
    "a semicolon joins two clauses in one sentence",
    (),
    lambda b: b.update(
        summary="A fictional kettle used only as a test fixture; the heating element is traced."
    ),
)
case(
    "summary-nbsp-break",
    "a no-break space before an uppercase letter is a break",
    ("summary_sentence",),
    lambda b: b.update(
        summary="Two heating parts. Two makers were found in the study.".replace(". Two", ". Two")
    ),
)
case(
    "summary-em-space-break",
    "an em space before an uppercase letter is a break",
    ("summary_sentence",),
    lambda b: b.update(summary="Two heating parts. Two makers were found in the study."),
)
case(
    "summary-decimal",
    "a decimal number inside a sentence",
    (),
    lambda b: b.update(
        summary="The fictional kettle draws 1.7 litres, and it is used only as a test fixture."
    ),
)

# The display-text rule (A3).
case(
    "display-title-markup",
    "an HTML tag in the title",
    ("display_markup",),
    lambda b: b.update(title="<script>alert(1)</script> Kettle"),
)
case(
    "display-title-entity",
    "an HTML entity in the title",
    ("display_markup",),
    lambda b: b.update(title="Test &amp; Kettle"),
)
case(
    "display-title-long",
    "a 10,000-character title (review m2)",
    ("display_length",),
    lambda b: b.update(title="X" * 10000),
)
case(
    "display-title-control",
    "a NUL character in the title (review m2)",
    ("display_control",),
    lambda b: b.update(title="Test\u0000Kettle"),
)
case(
    "display-title-bidi",
    "a right-to-left override in the title (review m2)",
    ("display_control",),
    lambda b: b.update(title="Test‮Kettle"),
)
case(
    "display-title-zero-width",
    "a zero-width space in the title",
    ("display_control",),
    lambda b: b.update(title="Test​Kettle"),
)
case(
    "display-title-edge-space",
    "a leading space in the title",
    ("display_whitespace",),
    lambda b: b.update(title=" Test Kettle"),
)
case(
    "display-category-markup",
    "markup in the category",
    ("display_markup",),
    lambda b: b.update(category="<b>Kettle</b>"),
)
case(
    "display-category-control",
    "a control character in the category",
    ("display_control",),
    lambda b: b.update(category="Kettle\u0007"),
)
case(
    "display-summary-entity",
    "an entity in the summary (review probe 50)",
    ("display_markup",),
    lambda b: b.update(summary="Electric kettle &amp; parts traced for the owner."),
)
case(
    "display-summary-control",
    "a bell character in the summary (review probe 04)",
    ("display_control",),
    lambda b: b.update(summary="Electric kettle\u0007 with parts traced for the owner."),
)
case(
    "display-statement-long",
    "a statement of 401 characters",
    ("display_length",),
    lambda b: claim(b, "element-listed").update(statement=long_text(401, ".")),
)
case(
    "display-value-long",
    "a claim value of 161 characters",
    ("display_length",),
    lambda b: claim(b, "element-listed").update(value=long_text(161)),
)
case(
    "display-locator-long",
    "a locator of 161 characters",
    ("display_length",),
    lambda b: claim(b, "element-listed")["citations"][0].update(locator=long_text(161)),
)
case(
    "display-gap-title-long",
    "a gap title of 81 characters",
    ("display_length",),
    lambda b: at(b, "gaps", "gap-body-plant").update(title=long_text(81)),
)
case(
    "display-source-title-markup",
    "markup in a source title",
    ("display_markup",),
    lambda b: source(b, "src-shop").update(title="Shop &lt;page&gt;"),
)
case(
    "display-ampersand-plain",
    "an ampersand that is not an entity is plain text",
    (),
    lambda b: b.update(title="Kettle R&D"),
)


# Conflicts (K1, A4).
def conflicting_pair(
    second_predicate: str, second_subject: str, value_length: int = 20
) -> Mutation:
    def mutate(b: Bundle) -> None:
        first = claim(b, "element-listed")
        other = claim(b, "element-process-claim")
        if second_subject != "heating_element":
            other = claim(b, "body-listed")
        other["predicate"] = second_predicate
        other["subject_id"] = second_subject
        first["conflicts_with"] = [other["id"]]
        other["conflicts_with"] = [first["id"]]
        first["value"] = long_text(value_length)
        other["value"] = long_text(value_length)

    return mutate


case(
    "conflict-same-subject-and-predicate",
    "two conflicting claims share subject and predicate",
    (),
    lambda b: conflicting_pair("listed_part", "heating_element")(b),
)
case(
    "conflict-predicate-differs",
    "a conflict across predicates (review M5)",
    ("conflict_predicate",),
    lambda b: conflicting_pair("process_step", "heating_element")(b),
)
case(
    "conflict-subject-differs",
    "a conflict across subjects",
    ("conflict_subject",),
    lambda b: conflicting_pair("listed_part", "body")(b),
)
case(
    "conflict-value-81",
    "a conflicting value of 81 characters is too long",
    ("conflict_value",),
    lambda b: conflicting_pair("listed_part", "heating_element", 81)(b),
)
case(
    "conflict-value-80",
    "a conflicting value of 80 characters is the limit",
    (),
    lambda b: conflicting_pair("listed_part", "heating_element", 80)(b),
)
case(
    "conflict-not-reciprocal",
    "a conflict link without its reverse",
    (
        "conflict_not_reciprocal",
        "conflict_predicate",
    ),
    lambda b: claim(b, "element-listed").update(conflicts_with=["element-process-claim"]),
)
case(
    "conflict-with-itself",
    "a claim that conflicts with itself",
    ("claim_self_conflict",),
    lambda b: claim(b, "element-listed").update(conflicts_with=["element-listed"]),
)


# Leads and hero parts (N5, N6, A5).
def add_context_claim_on_element(b: Bundle) -> None:
    own = new_claim(
        "element-context-own",
        "heating_element",
        status="manufacturer_claim",
        source_id="src-maker",
        snapshot_id="snap-maker",
        quote="nichrome wire coil",
        predicate="listed_part",
    )
    add_claim(b, own, "heating_element")
    b["edges"].append(
        {
            "id": "heating-customs-context",
            "source": "heating_element",
            "target": "kettle",
            "relationship": "customs_context",
            "claim_ids": ["element-context-own"],
        }
    )


def upstream_only_in_context(b: Bundle) -> None:
    spare = new_claim(
        "nichrome-spare",
        "nichrome",
        status="manufacturer_claim",
        source_id="src-maker",
        snapshot_id="snap-maker",
        quote="nichrome wire coil",
        predicate="alloy_listed",
    )
    add_claim(b, spare, "nichrome")
    b["edges"].append(
        {
            "id": "nichrome-context",
            "source": "nichrome",
            "target": "heating_element",
            "relationship": "listed_context",
            "claim_ids": ["nichrome-spare"],
        }
    )
    node(b, "heating_element")["lead_claim_ids"] = ["element-listed", "nichrome-spare"]


case(
    "lead-own-claim-named-only-by-context",
    "a lead about the node itself is attached to its node, so it may lead (review m1)",
    (),
    add_context_claim_on_element,
)
case(
    "lead-upstream-named-only-by-context",
    "a lead about an upstream part named only by a context edge cannot lead (A5)",
    ("lead_claim_unattached",),
    upstream_only_in_context,
)
case(
    "lead-unknown-status",
    "a lead with status unknown",
    ("lead_claim_unknown_status", "unknown_claim_on_line"),
    seq(
        set_status("element-listed", "unknown", "Unverified: the coil listing is not established."),
    ),
)
case(
    "lead-about-other-node",
    "a lead about a node downstream of the node",
    ("lead_claim_subject",),
    lambda b: node(b, "heating_element").update(
        lead_claim_ids=["element-listed", "kettle-listing"]
    ),
)
case(
    "lead-duplicate",
    "a lead repeated",
    ("lead_claims_duplicate",),
    lambda b: node(b, "heating_element").update(
        lead_claim_ids=["element-listed", "element-listed"]
    ),
)
case(
    "lead-four",
    "four leads, one more than the limit",
    ("lead_claims_limit",),
    lambda b: node(b, "heating_element").update(
        lead_claim_ids=[
            "element-listed",
            "element-maker-claim",
            "element-process-claim",
            "element-plant-claim",
        ]
    ),
)
case(
    "lead-unknown-claim",
    "a lead naming no claim",
    ("lead_claim_unknown",),
    lambda b: node(b, "heating_element").update(lead_claim_ids=["element-listed", "c-ghost"]),
)
case(
    "lead-not-an-array",
    "lead_claim_ids as text",
    (
        "hero_without_lead",
        "lead_claims_array",
    ),
    lambda b: node(b, "heating_element").update(lead_claim_ids="element-listed"),
)
case(
    "hero-empty-leads",
    "a hero node with an empty lead list",
    ("hero_without_lead",),
    lambda b: node(b, "heating_element").update(lead_claim_ids=[]),
)
case(
    "hero-no-lead-field",
    "a hero node with no lead field",
    ("hero_without_lead",),
    lambda b: node(b, "heating_element").pop("lead_claim_ids"),
)

# Claims, citations and evidence (R2, R14, R17, E-status rules).
case(
    "claim-status-invalid",
    "a status the contract does not list",
    ("claim_status",),
    set_field("claims", "lid-listed", "status", "guess"),
)
case(
    "claim-scope-invalid",
    "a scope the contract does not list",
    ("claim_scope",),
    set_field("claims", "lid-listed", "scope", "guess"),
)
case(
    "claim-tier-invalid",
    "a tier that is neither cited nor probable",
    ("claim_tier",),
    set_field("claims", "lid-listed", "tier", "maybe"),
)
case(
    "claim-tier-status-mismatch",
    "a probable claim recorded as cited",
    ("tier_status_mismatch", "cited_claim_industry_only"),
    set_field("claims", "nickel-industry", "tier", "cited"),
)
case(
    "claim-probable-on-firm",
    "a probable claim pinned on an actor (R3)",
    ("probable_claim_on_firm",),
    lambda b: add_claim(
        b,
        new_claim(
            "maker-industry",
            "element_maker",
            status="industry_typical",
            scope="industry_context",
            tier="probable",
            source_id="src-industry",
            snapshot_id="snap-industry",
            quote="nickel and chromium",
        ),
        "element_maker",
    ),
)
case(
    "claim-no-citation",
    "a documented claim with no citation",
    ("claim_without_citation",),
    set_field("claims", "lid-listed", "citations", []),
)
case(
    "claim-quote-not-in-snapshot",
    "a quote that is not in its snapshot",
    ("quote_mismatch",),
    lambda b: claim(b, "lid-listed")["citations"][0].update(
        quote="a phrase the excerpt never says"
    ),
)
case(
    "claim-quote-too-short",
    "a quote of two characters (R17a)",
    ("quote_too_short",),
    lambda b: claim(b, "lid-listed")["citations"][0].update(quote="ab"),
)
case(
    "claim-quote-empty",
    "an empty quote",
    ("citation_quote",),
    lambda b: claim(b, "lid-listed")["citations"][0].update(quote=""),
)
case(
    "claim-citation-snapshot-missing",
    "a citation to a snapshot that does not exist",
    ("citation_snapshot",),
    lambda b: claim(b, "lid-listed")["citations"][0].update(snapshot_id="snap-ghost"),
)
case(
    "claim-citation-source-missing",
    "a citation to a source that does not exist",
    (
        "citation_linkage",
        "citation_source",
    ),
    lambda b: claim(b, "lid-listed")["citations"][0].update(source_id="src-ghost"),
)
case(
    "claim-citation-linkage",
    "a citation whose snapshot belongs to another source",
    (
        "citation_linkage",
        "evidence_laundering",
    ),
    lambda b: claim(b, "lid-listed")["citations"][0].update(source_id="src-maker"),
)
case(
    "claim-citation-locator-empty",
    "a citation with no locator",
    ("citation_locator",),
    lambda b: claim(b, "lid-listed")["citations"][0].update(locator=""),
)
case(
    "claim-citation-not-an-object",
    "a citation that is text",
    ("citation_type",),
    lambda b: claim(b, "lid-listed").update(citations=["src-shop"]),
)
case(
    "claim-predicate-empty",
    "an empty predicate",
    ("claim_field",),
    lambda b: claim(b, "lid-listed").update(predicate=""),
)
case(
    "claim-value-no-letter",
    "a value with no letter or digit",
    ("text_not_meaningful",),
    lambda b: claim(b, "lid-listed").update(value="..."),
)
case(
    "claim-subject-missing",
    "a claim about a node that does not exist",
    (
        "claim_subject",
        "edge_claim_subject",
        "lead_claim_subject",
        "node_claim_subject",
    ),
    lambda b: claim(b, "element-listed").update(subject_id="ghost"),
)
case(
    "claim-not-listed-by-subject",
    "the subject node does not list its claim",
    ("claim_not_attached",),
    lambda b: node(b, "heating_element")["claim_ids"].remove("element-listed"),
)
case(
    "node-lists-another-subjects-claim",
    "a node lists a claim whose subject is another node (R15a)",
    ("node_claim_subject",),
    lambda b: node(b, "heating_element")["claim_ids"].append("body-listed"),
)
case(
    "node-lists-missing-claim",
    "a node lists a claim that does not exist",
    ("missing_claim",),
    lambda b: node(b, "heating_element")["claim_ids"].append("c-ghost"),
)
case(
    "node-claims-not-a-list",
    "a node's claim_ids is text",
    (
        "claim_not_attached",
        "node_claims",
    ),
    lambda b: node(b, "heating_element").update(claim_ids="element-listed"),
)
case(
    "claim-manufacturer-without-manufacturer",
    "a manufacturer claim that cites a retailer",
    ("manufacturer_status_source",),
    lambda b: claim(b, "body-listed").update(status="manufacturer_claim"),
)
case(
    "claim-anecdote-without-anecdote",
    "an anecdote that cites no owner account",
    ("anecdote_status_source",),
    lambda b: claim(b, "body-listed").update(status="anecdotal"),
)
case(
    "claim-owner-without-statement",
    "an owner's claim that cites no owner statement",
    ("owner_status_source",),
    lambda b: claim(b, "body-listed").update(status="owner_reported"),
)
case(
    "claim-documented-by-manufacturer-only",
    "a documented claim supported only by a manufacturer (evidence laundering)",
    ("evidence_laundering",),
    lambda b: claim(b, "body-listed").update(
        citations=[dict(claim(b, "element-listed")["citations"][0])]
    ),
)
case(
    "claim-owner-origin-without-statement",
    "an owner's claim that asserts origin, citing a manufacturer only",
    ("owner_origin_scope",),
    lambda b: claim(b, "kettle-listing").update(scope="owner_unit", value="made in Test City"),
)
case(
    "claim-unknown-without-uncertainty",
    "an unknown claim that does not say it is unknown",
    ("unknown_certainty", "unknown_claim_on_line"),
    lambda b: claim(b, "lid-listed").update(
        status="unknown", statement="The lid is moulded from plastic."
    ),
)
case(
    "claim-unknown-on-edge",
    "an unknown claim that supports an edge (R16a)",
    ("unknown_claim_on_line",),
    set_status("cord-listed", "unknown", "Unverified: the cord is not established."),
)
case(
    "inference-without-premises",
    "an inference that names no premise",
    ("inference_without_premises",),
    lambda b: add_claim(
        b,
        new_claim(
            "body-inferred",
            "body",
            status="inferred",
            source_id="src-shop",
            snapshot_id="snap-shop",
        ),
        "body",
    ),
)
case(
    "inference-from-probable",
    "an inference that rests on a probable claim (R16b)",
    ("inferred_from_probable",),
    lambda b: add_claim(
        b,
        new_claim(
            "body-from-industry",
            "body",
            status="inferred",
            source_id="src-shop",
            snapshot_id="snap-shop",
            premises=["nickel-industry"],
        ),
        "body",
    ),
)
case(
    "inference-premise-cycle",
    "two inferences that rest on each other",
    ("premise_cycle",),
    lambda b: (
        add_claim(
            b,
            new_claim(
                "loop-a",
                "body",
                status="inferred",
                source_id="src-shop",
                snapshot_id="snap-shop",
                premises=["loop-b"],
            ),
            "body",
        ),
        add_claim(
            b,
            new_claim(
                "loop-b",
                "body",
                status="inferred",
                source_id="src-shop",
                snapshot_id="snap-shop",
                premises=["loop-a"],
            ),
            "body",
        ),
    ),
)
case(
    "inference-premise-missing",
    "an inference whose premise does not exist",
    ("missing_reference",),
    lambda b: add_claim(
        b,
        new_claim(
            "body-inferred",
            "body",
            status="inferred",
            source_id="src-shop",
            snapshot_id="snap-shop",
            premises=["c-ghost"],
        ),
        "body",
    ),
)
case(
    "claim-premises-not-a-list",
    "premise_claim_ids is text",
    ("premises_array",),
    lambda b: claim(b, "lid-listed").update(premise_claim_ids="x"),
)
case(
    "claim-conflicts-not-a-list",
    "conflicts_with is text",
    ("conflicts_array",),
    lambda b: claim(b, "lid-listed").update(conflicts_with="x"),
)
case(
    "probable-claim-through-firm-process",
    "a probable claim named by a process of an actor (R15b)",
    ("probable_claim_on_firm_via",),
    lambda b: b["processes"].append(
        {
            "id": "ps-maker-industry",
            "node_id": "element_maker",
            "order": 1,
            "title": "Make the element",
            "summary": "The element is made in batches.",
            "place_id": None,
            "claim_ids": ["nickel-industry"],
        }
    ),
)

# Snapshots and sources (D1, R17c, E-capture).
case(
    "snapshot-url-differs",
    "a snapshot whose url differs from its source",
    ("snapshot_url_mismatch",),
    lambda b: snapshot(b, "snap-shop").update(original_url="https://example.test/other"),
)
case(
    "snapshot-source-missing",
    "a snapshot whose source does not exist",
    ("snapshot_source", "citation_linkage"),
    lambda b: snapshot(b, "snap-shop").update(source_id="src-ghost"),
)
case(
    "snapshot-hash-wrong",
    "a snapshot hash that does not match its content (gate only)",
    ("snapshot_hash_mismatch",),
    lambda b: snapshot(b, "snap-shop").update(sha256="0" * 64),
)
case(
    "snapshot-content-empty",
    "a snapshot with no content",
    ("snapshot_content", "quote_mismatch"),
    lambda b: snapshot(b, "snap-shop").update(content="", sha256=sha("")),
)
case(
    "snapshot-too-large",
    "a snapshot of 20,001 characters: an archive, not an excerpt",
    ("snapshot_too_large",),
    grow_snapshot,
)
case(
    "snapshot-capture-method-empty",
    "a snapshot without a capture method",
    ("capture_method",),
    lambda b: snapshot(b, "snap-shop").update(capture_method=""),
)
case(
    "snapshot-timestamp-bad",
    "a snapshot capture time with no timezone",
    ("invalid_timestamp",),
    lambda b: snapshot(b, "snap-shop").update(retrieved_at="2026-01-22T09:00:00"),
)
case(
    "source-url-userinfo",
    "a source url with a username (R17c)",
    ("source_url",),
    lambda b: (
        source(b, "src-shop").update(url="https://user@example.test/shop"),
        snapshot(b, "snap-shop").update(original_url="https://user@example.test/shop"),
    ),
)
case(
    "source-url-null-retailer",
    "a null url on a retailer source (D1)",
    ("source_url", "snapshot_url_null"),
    lambda b: (
        source(b, "src-shop").update(url=None),
        snapshot(b, "snap-shop").update(original_url=None),
    ),
)
case(
    "source-kind-invalid",
    "a source kind the contract does not list",
    ("source_kind",),
    lambda b: source(b, "src-shop").update(kind="blog"),
)
case(
    "source-title-empty",
    "a source with no title",
    ("source_title",),
    lambda b: source(b, "src-shop").update(title=""),
)
case(
    "source-publisher-empty",
    "a source with no publisher",
    ("source_publisher",),
    lambda b: source(b, "src-shop").update(publisher=""),
)
case(
    "source-timestamp-bad",
    "a source retrieval time with no timezone",
    ("invalid_timestamp",),
    lambda b: source(b, "src-shop").update(retrieved_at="yesterday"),
)
case(
    "source-retrieved-in-future",
    "a source retrieved in 2099",
    ("timestamp_in_future",),
    lambda b: source(b, "src-shop").update(retrieved_at="2099-01-01T00:00:00Z"),
)
case(
    "source-id-differs-by-case",
    "two source ids that differ only by letter case",
    ("duplicate_id_case",),
    lambda b: b["sources"].append(
        dict(source(b, "src-maker"), id="SRC-MAKER", url="https://example.test/other-maker")
    ),
)
case(
    "source-id-repeated",
    "two sources with the same id",
    ("duplicate_id",),
    lambda b: b["sources"].append(dict(source(b, "src-maker"), url="https://example.test/second")),
)

# Nodes, hero parts and illustration (R4, R8, R9, R12).
case(
    "node-kind-invalid",
    "a node kind the contract does not list",
    (
        "hero_node_kind",
        "illustration_part_node",
        "node_kind",
    ),
    set_field("nodes", "body", "kind", "widget"),
)
case(
    "node-chain-tier-wrong",
    "a component at chain tier 2",
    ("bad_chain_tier",),
    set_field("nodes", "heating_element", "chain_tier", 2),
)
case(
    "node-label-empty",
    "a node label that is blank",
    (
        "display_whitespace",
        "text_not_meaningful",
    ),
    set_field("nodes", "lid", "label", " "),
)
case(
    "node-hotspot-out-of-range",
    "a hotspot past 100",
    ("hotspot",),
    lambda b: node(b, "lid").update(hotspot={"x": 120, "y": 14}),
)
case(
    "node-id-differs-by-case",
    "two nodes whose ids differ only by case",
    (
        "duplicate_id_case",
        "lead_claim_subject",
    ),
    lambda b: b["nodes"].append(dict(node(b, "body"), id="Body", claim_ids=[])),
)
case(
    "node-id-repeated",
    "two nodes with the same id",
    ("duplicate_id",),
    lambda b: b["nodes"].append(dict(node(b, "body"), claim_ids=[])),
)
case(
    "node-claims-missing",
    "a node with no claim_ids",
    (
        "claim_not_attached",
        "node_claims",
    ),
    lambda b: node(b, "lid").pop("claim_ids"),
)
case(
    "hero-not-a-component",
    "a product named as a hero part",
    (
        "hero_node_kind",
        "hero_without_part",
    ),
    lambda b: b["hero_node_ids"].append("kettle"),
)
case(
    "hero-unknown",
    "a hero that names no node",
    (
        "hero_node_unknown",
        "hero_without_part",
    ),
    lambda b: b["hero_node_ids"].append("ghost"),
)
case("hero-empty", "no hero parts", ("hero_nodes",), lambda b: b.update(hero_node_ids=[]))
case(
    "hero-without-part",
    "a hero part with no illustration part",
    ("hero_without_part",),
    lambda b: b["illustration"].update(
        parts=[p for p in b["illustration"]["parts"] if p["node_id"] != "body"]
    ),
)
case(
    "illustration-asset-path",
    "an asset name with a folder in it",
    ("illustration_asset",),
    lambda b: b["illustration"].update(asset="drawings/kettle.svg"),
)
case(
    "illustration-view-box-zero",
    "a view box with a zero width",
    ("illustration_view_box",),
    lambda b: b["illustration"].update(view_box=[0, 480]),
)
case(
    "illustration-view-box-three",
    "a view box of three numbers",
    ("illustration_view_box",),
    lambda b: b["illustration"].update(view_box=[640, 480, 1]),
)
case(
    "illustration-group-repeated",
    "two parts with the same group id",
    ("illustration_group_duplicate",),
    lambda b: b["illustration"]["parts"].append(dict(b["illustration"]["parts"][0])),
)
case(
    "illustration-part-on-material",
    "a part drawn for a material",
    ("illustration_part_node",),
    lambda b: b["illustration"]["parts"].append(
        {"node_id": "nickel", "group_id": "kettle-nickel", "explode": {"dx": 0, "dy": 0}}
    ),
)
case(
    "illustration-explode-text",
    "an explode offset that is text",
    ("illustration_explode",),
    lambda b: b["illustration"]["parts"][0].update(explode={"dx": "wide", "dy": 0}),
)
case(
    "illustration-part-not-an-object",
    "a part that is text",
    (
        "hero_without_part",
        "illustration_part",
    ),
    lambda b: b["illustration"]["parts"].__setitem__(0, "kettle-body"),
)
case(
    "illustration-group-id-bad",
    "a group id with a space",
    ("illustration_group_id",),
    lambda b: b["illustration"]["parts"][0].update(group_id="kettle body"),
)
case(
    "illustration-parts-not-a-list",
    "parts as text",
    ("illustration_parts",),
    lambda b: b["illustration"].update(parts="none"),
)
case(
    "illustration-missing",
    "no illustration",
    ("illustration",),
    lambda b: b.pop("illustration"),
)

# Edges, places, processes, routes, chapters and gaps (R5, R6, R7, R10, R11, R13, R15, R19).
case(
    "edge-self",
    "an edge from a node to itself",
    (
        "edge_self",
        "edge_claim_subject",
    ),
    lambda b: edge(b, "element-in-kettle").update(source="kettle", target="kettle"),
)
case(
    "edge-cycle",
    "a supply loop: the element feeds the kettle and the kettle feeds the element (R19b)",
    ("edge_cycle",),
    lambda b: b["edges"].append(
        {
            "id": "kettle-back",
            "source": "kettle",
            "target": "heating_element",
            "relationship": "part_of",
            "claim_ids": ["element-listed"],
        }
    ),
)
case(
    "edge-node-missing",
    "an edge to a node that does not exist",
    ("edge_node",),
    lambda b: edge(b, "lid-in-kettle").update(target="ghost"),
)
case(
    "edge-without-claims",
    "an edge with no claim",
    ("edge_claims",),
    lambda b: edge(b, "lid-in-kettle").update(claim_ids=[]),
)
case(
    "edge-claim-off-endpoint",
    "an edge that names a claim about another node",
    ("edge_claim_subject",),
    lambda b: edge(b, "body-in-kettle").update(claim_ids=["element-listed"]),
)
case(
    "edge-probable-to-maker",
    "a probable claim on an edge that joins an actor (R10)",
    ("probable_edge_to_firm",),
    lambda b: (
        add_claim(
            b,
            new_claim(
                "body-industry",
                "body",
                status="industry_typical",
                scope="industry_context",
                tier="probable",
                source_id="src-industry",
                snapshot_id="snap-industry",
                quote="nickel and chromium",
            ),
            "body",
        ),
        edge(b, "body-maker-makes-body")["claim_ids"].append("body-industry"),
    ),
)
case(
    "edge-claim-missing",
    "an edge that names a claim that does not exist",
    ("missing_reference",),
    lambda b: edge(b, "lid-in-kettle").update(claim_ids=["c-ghost"]),
)
case(
    "edge-id-repeated",
    "two edges with the same id",
    ("duplicate_id",),
    lambda b: b["edges"].append(dict(edge(b, "lid-in-kettle"))),
)
case(
    "place-node-missing",
    "a place that names no existing node",
    ("missing_reference", "place_orphan"),
    lambda b: place(b, "pl-nickel").update(node_ids=["ghost"]),
)
case(
    "place-claim-missing",
    "a place that names a claim that does not exist",
    ("missing_reference",),
    lambda b: place(b, "pl-nickel").update(claim_ids=["c-ghost"]),
)
case(
    "place-country-invalid",
    "a country that is three letters",
    ("bad_country",),
    lambda b: place(b, "pl-nickel").update(country="AUS"),
)
case(
    "place-latitude-out-of-range",
    "a latitude of 95",
    ("place_coordinate",),
    lambda b: place(b, "pl-nickel").update(lat=95),
)
case(
    "place-probable-only-at-city",
    "a city pinned on industry-level data only (R13)",
    ("probable_place_precision",),
    lambda b: place(b, "pl-nickel").update(precision="city"),
)
case(
    "place-label-blank",
    "a place with a blank label",
    (
        "display_whitespace",
        "text_not_meaningful",
    ),
    lambda b: place(b, "pl-nickel").update(label=" "),
)
case(
    "place-id-repeated",
    "two places with the same id",
    ("duplicate_id",),
    lambda b: b["places"].append(dict(place(b, "pl-nickel"))),
)
case(
    "place-names-firm-with-probable-claim",
    "a place of an actor that carries a probable claim (R15b)",
    ("probable_claim_on_firm_via",),
    lambda b: (
        place(b, "test-hq").update(
            node_ids=["element_maker"], claim_ids=["element-maker-claim", "nickel-industry"]
        ),
    ),
)
case(
    "process-node-missing",
    "a process step for a node that does not exist",
    ("process_node",),
    lambda b: b["processes"].append(
        {
            "id": "ps-ghost",
            "node_id": "ghost",
            "order": 1,
            "title": "Step",
            "summary": "A step.",
            "place_id": None,
            "claim_ids": ["body-listed"],
        }
    ),
)
case(
    "process-order-zero",
    "a process order of 0",
    ("process_order",),
    set_field("processes", "ps-coil", "order", 0),
)
case(
    "process-order-repeated",
    "two steps of one node with the same order",
    ("process_order_duplicate",),
    lambda b: b["processes"].append(dict(by_id(b["processes"], "ps-coil"), id="ps-coil-2")),
)
case(
    "process-place-missing",
    "a step at a place that does not exist",
    ("process_place",),
    set_field("processes", "ps-coil", "place_id", "pl-ghost"),
)
case(
    "process-without-claims",
    "a step with no claim",
    ("process_claims",),
    set_field("processes", "ps-coil", "claim_ids", []),
)
case(
    "process-claim-missing",
    "a step that names a claim that does not exist",
    ("missing_reference",),
    set_field("processes", "ps-coil", "claim_ids", ["c-ghost"]),
)
case(
    "process-title-blank",
    "a step with a blank title",
    (
        "display_whitespace",
        "text_not_meaningful",
    ),
    set_field("processes", "ps-coil", "title", "  "),
)
case(
    "process-id-repeated",
    "two steps with the same id",
    ("duplicate_id",),
    lambda b: b["processes"].append(dict(by_id(b["processes"], "ps-coil"), order=2)),
)
case(
    "route-valid",
    "a route between two places, cited on both ends",
    (),
    lambda b: b["routes"].append(
        {
            "id": "route-element",
            "from_place_id": "pl-element-plant",
            "to_place_id": "test-hq",
            "mode": "road",
            "node_ids": ["heating_element"],
            "claim_ids": ["element-plant-claim"],
            "tier": "cited",
        }
    ),
)
case(
    "route-place-missing",
    "a route to a place that does not exist",
    ("route_place",),
    lambda b: b["routes"].append(
        {
            "id": "route-x",
            "from_place_id": "pl-element-plant",
            "to_place_id": "pl-ghost",
            "mode": "road",
            "node_ids": ["heating_element"],
            "claim_ids": ["element-plant-claim"],
            "tier": "cited",
        }
    ),
)
case(
    "route-same-place",
    "a route from a place to itself",
    ("route_places_equal",),
    lambda b: b["routes"].append(
        {
            "id": "route-x",
            "from_place_id": "test-hq",
            "to_place_id": "test-hq",
            "mode": "road",
            "node_ids": ["heating_element"],
            "claim_ids": ["element-plant-claim"],
            "tier": "cited",
        }
    ),
)
case(
    "route-mode-invalid",
    "a route by a mode the contract does not list",
    ("route_mode",),
    lambda b: b["routes"].append(
        {
            "id": "route-x",
            "from_place_id": "pl-element-plant",
            "to_place_id": "test-hq",
            "mode": "hover",
            "node_ids": ["heating_element"],
            "claim_ids": ["element-plant-claim"],
            "tier": "cited",
        }
    ),
)
case(
    "route-without-nodes",
    "a route that names no node",
    ("route_nodes",),
    lambda b: b["routes"].append(
        {
            "id": "route-x",
            "from_place_id": "pl-element-plant",
            "to_place_id": "test-hq",
            "mode": "road",
            "node_ids": [],
            "claim_ids": ["element-plant-claim"],
            "tier": "cited",
        }
    ),
)
case(
    "route-without-claims",
    "a route with no claim",
    ("route_claims",),
    lambda b: b["routes"].append(
        {
            "id": "route-x",
            "from_place_id": "pl-element-plant",
            "to_place_id": "test-hq",
            "mode": "road",
            "node_ids": ["heating_element"],
            "claim_ids": [],
            "tier": "cited",
        }
    ),
)
case(
    "route-tier-invalid",
    "a route tier the contract does not list",
    ("route_tier",),
    lambda b: b["routes"].append(
        {
            "id": "route-x",
            "from_place_id": "pl-element-plant",
            "to_place_id": "test-hq",
            "mode": "road",
            "node_ids": ["heating_element"],
            "claim_ids": ["element-plant-claim"],
            "tier": "maybe",
        }
    ),
)
case(
    "route-tier-mismatch",
    "a route marked probable on cited claims alone (D2)",
    ("route_tier_mismatch",),
    lambda b: b["routes"].append(
        {
            "id": "route-x",
            "from_place_id": "pl-element-plant",
            "to_place_id": "test-hq",
            "mode": "road",
            "node_ids": ["heating_element"],
            "claim_ids": ["element-plant-claim"],
            "tier": "probable",
        }
    ),
)
case(
    "route-through-firm-with-probable",
    "a route through an actor that carries a probable claim (R15b)",
    ("probable_claim_on_firm_via",),
    lambda b: b["routes"].append(
        {
            "id": "route-x",
            "from_place_id": "pl-element-plant",
            "to_place_id": "test-hq",
            "mode": "road",
            "node_ids": ["element_maker"],
            "claim_ids": ["nickel-industry"],
            "tier": "probable",
        }
    ),
)
case(
    "route-unknown-claim-on-line",
    "a route supported by an unknown claim (R16a)",
    (
        "route_tier_mismatch",
        "unknown_claim_on_line",
    ),
    lambda b: (
        set_status(
            "element-plant-claim", "unknown", "Unverified: the plant address is not established."
        )(b),
        b["routes"].append(
            {
                "id": "route-x",
                "from_place_id": "pl-element-plant",
                "to_place_id": "test-hq",
                "mode": "road",
                "node_ids": ["heating_element"],
                "claim_ids": ["element-plant-claim"],
                "tier": "probable",
            }
        ),
    ),
)
case(
    "route-id-repeated",
    "two routes with the same id",
    ("duplicate_id",),
    lambda b: (
        b["routes"].append(
            {
                "id": "route-x",
                "from_place_id": "pl-element-plant",
                "to_place_id": "test-hq",
                "mode": "road",
                "node_ids": ["heating_element"],
                "claim_ids": ["element-plant-claim"],
                "tier": "cited",
            }
        ),
        b["routes"].append(
            {
                "id": "route-x",
                "from_place_id": "pl-element-plant",
                "to_place_id": "test-hq",
                "mode": "road",
                "node_ids": ["heating_element"],
                "claim_ids": ["element-plant-claim"],
                "tier": "cited",
            }
        ),
    ),
)
case(
    "chapter-node-missing",
    "a chapter that names a node that does not exist",
    ("missing_reference",),
    lambda b: at(b, "chapters", "ch-body").update(node_ids=["ghost"]),
)
case(
    "chapter-claim-missing",
    "a chapter that names a claim that does not exist",
    ("missing_reference",),
    lambda b: at(b, "chapters", "ch-body").update(claim_ids=["c-ghost"]),
)
case(
    "chapter-id-repeated",
    "two chapters with the same id",
    ("duplicate_id",),
    lambda b: b["chapters"].append(dict(at(b, "chapters", "ch-body"))),
)
case(
    "gap-node-missing",
    "an open question about a node that does not exist",
    ("missing_reference",),
    lambda b: at(b, "gaps", "gap-body-plant").update(node_ids=["ghost"]),
)
case(
    "gap-title-blank",
    "an open question with a blank title",
    (
        "display_whitespace",
        "text_not_meaningful",
    ),
    lambda b: at(b, "gaps", "gap-body-plant").update(title="  "),
)

# Top-level text and dates.
case(
    "bundle-id-invalid",
    "a bundle id that is a path",
    ("invalid_id",),
    lambda b: b.update(id="kettle/../x"),
)
case(
    "researched-at-invalid",
    "researched_at with no timezone",
    ("invalid_timestamp",),
    lambda b: b.update(researched_at="2026-01-22T09:00:00"),
)
case(
    "researched-at-in-future",
    "researched_at in 2099",
    (
        "revised_before_researched",
        "timestamp_in_future",
    ),
    lambda b: b.update(researched_at="2099-01-01T00:00:00Z"),
)
case(
    "revised-before-researched",
    "revised_at one second before researched_at",
    ("revised_before_researched",),
    lambda b: b.update(revised_at="2026-01-22T08:59:59Z"),
)
case(
    "revised-equal-researched",
    "revised_at equal to researched_at",
    (),
    lambda b: b.update(revised_at=b["researched_at"]),
)
case(
    "product-scope-empty",
    "an empty product scope",
    ("required_string",),
    lambda b: b.update(product_scope=""),
)
case(
    "category-41",
    "a category of 41 characters",
    ("category_length",),
    lambda b: b.update(category="X" * 41),
)
case(
    "journey-title-61",
    "a journey title of 61 characters",
    ("journey_title_length",),
    lambda b: b["journey"].update(overview_title="X" * 61),
)
case("journey-null", "journey as null", ("journey_shape",), lambda b: b.update(journey=None))

# The shared registry (schema 2.2, A-registry).
case(
    "registry-actor-without-record",
    "an actor with no maker record and no local marker",
    ("registry_required",),
    lambda b: node(b, "element_maker").pop("registry_id"),
)
case(
    "registry-place-without-record",
    "a place with no record and no local marker",
    ("registry_required",),
    lambda b: (
        place(b, "pl-element-plant").pop("registry_local", None)
        or (
            place(b, "pl-element-plant").pop("registry", None),
            place(b, "pl-element-plant").pop("registry_reason", None),
        )
    ),
)
case(
    "registry-local-without-reason",
    "a local place with no reason",
    ("registry_reason",),
    lambda b: place(b, "pl-nickel").pop("registry_reason"),
)
case(
    "registry-reason-without-local",
    "a reason on a place that names a record",
    ("registry_reason",),
    lambda b: place(b, "test-hq").update(registry_reason="A reason with no local marker."),
)
case(
    "registry-marker-not-local",
    "a registry marker other than local",
    (
        "registry_marker",
        "registry_reason",
        "registry_required",
    ),
    lambda b: place(b, "pl-nickel").update(registry="shared"),
)
case(
    "registry-id-not-a-slug",
    "a maker id with capitals",
    ("registry_id_shape",),
    lambda b: node(b, "element_maker").update(registry_id="MK-Element"),
)
case(
    "registry-id-on-product",
    "a registry id on the product node",
    ("registry_kind",),
    lambda b: node(b, "kettle").update(registry_id="mk-test-element-works"),
)
case(
    "registry-place-id-on-component",
    "a place id on a component",
    ("registry_kind",),
    lambda b: node(b, "body").update(place_registry_id="pl-test-hq"),
)
case(
    "registry-local-and-id",
    "an actor that is both local and registered",
    ("registry_conflict",),
    lambda b: node(b, "body_maker").update(registry="local", registry_reason="Both at once."),
)
case(
    "registry-local-actor-valid",
    "an actor with no record, marked local with a reason",
    (),
    lambda b: (
        node(b, "body_maker").pop("registry_id"),
        node(b, "body_maker").update(
            registry="local", registry_reason="A moulder named in one listing, with no record."
        ),
    ),
)
case(
    "registry-facility-place-id-valid",
    "a facility that names its place record",
    (),
    lambda b: node(b, "element_plant").update(place_registry_id="pl-test-hq"),
)
case(
    "registry-on-version-2-1",
    "registry fields on a 2.1 bundle",
    ("unknown_field",),
    lambda b: b.update(schema_version="2.1"),
)

# The probes of the wave-2 review, ported to the test kettle (scratchpad adv/, 50 cases).
PROBES: list[tuple[str, str, tuple[str, ...], Mutation]] = [
    (
        "review-probe-01-summary-no-space",
        "two sentences with no space (review M3)",
        ("summary_sentence",),
        lambda b: b.update(
            summary=(
                "Seven plants could make the derailleur.Which factory made the frame is not known."
            )
        ),
    ),
    (
        "review-probe-02-summary-no-terminal-punctuation",
        "no terminal punctuation",
        ("summary_sentence",),
        lambda b: b.update(summary="A road bicycle whose frame was built somewhere unknown"),
    ),
    (
        "review-probe-03-summary-html",
        "an image tag in the summary",
        ("display_markup",),
        lambda b: b.update(summary="<img src=x onerror=alert(1)> Road bicycle study of parts."),
    ),
    (
        "review-probe-04-summary-bell",
        "a bell character in the summary",
        ("display_control",),
        lambda b: b.update(summary="Road bicycle study\u0007 with parts traced."),
    ),
    (
        "review-probe-05-summary-newline-nul",
        "a NUL and a line break",
        ("display_control", "summary_sentence"),
        lambda b: b.update(summary="Road bicycle study\u0000 with parts traced.\nSecond line."),
    ),
    (
        "review-probe-06-summary-vs",
        "vs. in a summary",
        (),
        lambda b: b.update(summary="Made by Acme vs. Beta in Taiwan, traced for the owner."),
    ),
    (
        "review-probe-07-summary-quote",
        "two sentences with a quotation",
        ("summary_sentence",),
        lambda b: b.update(summary='One fact. "Two" facts here, all traced.'),
    ),
    (
        "review-probe-08-summary-ellipsis",
        "an ellipsis joined to a word",
        ("summary_sentence",),
        lambda b: b.update(summary="Parts were traced...and two lines are open."),
    ),
    (
        "review-probe-09-summary-zero-width",
        "zero-width characters before a letter",
        ("display_control",),
        lambda b: b.update(summary="​​​​​​​A road bicycle, traced."),
    ),
    (
        "review-probe-10-category-html",
        "markup in the category",
        ("display_markup",),
        lambda b: b.update(category="<b>Road</b> bike"),
    ),
    (
        "review-probe-11-category-control",
        "a NUL in the category",
        ("display_control",),
        lambda b: b.update(category="Road\u0000bike"),
    ),
    (
        "review-probe-12-category-bidi",
        "a bidi override in the category",
        ("display_control",),
        lambda b: b.update(category="Road‮bike"),
    ),
    (
        "review-probe-13-title-html",
        "a script tag in the title",
        ("display_markup",),
        lambda b: b.update(title="<script>alert(1)</script> Kettle"),
    ),
    (
        "review-probe-14-title-10k",
        "a 10,000-character title",
        ("display_length",),
        lambda b: b.update(title="X" * 10000),
    ),
    (
        "review-probe-15-title-control",
        "control characters in the title",
        ("display_control",),
        lambda b: b.update(title="Kettle\u0000\u0008"),
    ),
    ("review-probe-16-number-0", "number 0", ("item_number",), lambda b: b.update(number=0)),
    (
        "review-probe-17-number-1e3",
        "number 1000.0",
        ("item_number",),
        lambda b: b.update(number=1000.0),
    ),
    (
        "review-probe-18-number-text",
        "number as text",
        ("item_number",),
        lambda b: b.update(number="1"),
    ),
    ("review-probe-19-number-1-0", "number 1.0", ("item_number",), lambda b: b.update(number=1.0)),
    (
        "review-probe-20-number-true",
        "number true",
        ("item_number",),
        lambda b: b.update(number=True),
    ),
    (
        "review-probe-21-number-huge",
        "number 10**30",
        ("item_number",),
        lambda b: b.update(number=10**30),
    ),
    (
        "review-probe-22-revised-equal",
        "revised equal to researched",
        (),
        lambda b: b.update(revised_at=b["researched_at"]),
    ),
    (
        "review-probe-23-revised-one-second-before",
        "revised one second before researched",
        ("revised_before_researched",),
        lambda b: b.update(revised_at="2026-01-22T08:59:59Z"),
    ),
    (
        "review-probe-24-revised-same-instant",
        "revised at the same instant in another offset",
        (),
        lambda b: b.update(revised_at="2026-01-22T14:00:00+05:00"),
    ),
    (
        "review-probe-25-schema-2-0-with-fields",
        "schema 2.0 with the 2.1 fields",
        ("unknown_field",),
        lambda b: b.update(schema_version="2.0"),
    ),
    (
        "review-probe-26-schema-2-1-without-fields",
        "schema 2.1 without its fields",
        (
            "item_number",
            "summary_length",
            "category_length",
            "invalid_timestamp",
            "unknown_field",
        ),
        lambda b: (
            [b.pop(k, None) for k in ("number", "category", "summary", "revised_at")]
            and b.update(schema_version="2.1")
        ),
    ),
    (
        "review-probe-27-journey-unknown-key",
        "an extra key in journey",
        ("unknown_field",),
        lambda b: b["journey"].update(extra="x"),
    ),
    (
        "review-probe-28-journey-title-61",
        "a 61-character journey title",
        ("journey_title_length",),
        lambda b: b["journey"].update(overview_title="x" * 61),
    ),
    (
        "review-probe-29-journey-null-title",
        "a null journey title",
        ("journey_title_length",),
        lambda b: b["journey"].update(explode_title=None),
    ),
    (
        "review-probe-30-hero-empty-lead",
        "a hero with an empty lead array",
        ("hero_without_lead",),
        lambda b: node(b, "heating_element").update(lead_claim_ids=[]),
    ),
    (
        "review-probe-31-lead-unknown-status",
        "a lead with status unknown",
        ("lead_claim_unknown_status", "unknown_claim_on_line"),
        set_status("element-listed", "unknown", "Unverified: the coil listing is not established."),
    ),
    (
        "review-probe-32-lead-case-variant",
        "a lead id that differs in case",
        ("lead_claim_unknown",),
        lambda b: node(b, "heating_element").update(
            lead_claim_ids=["element-listed", "ELEMENT-LISTED"]
        ),
    ),
    (
        "review-probe-33-lead-other-node",
        "a lead about a node that is not upstream",
        ("lead_claim_subject",),
        lambda b: node(b, "heating_element").update(lead_claim_ids=["kettle-listing"]),
    ),
    (
        "review-probe-34-lead-context-only-own-claim",
        "a claim about the node named only by a context edge (review m1)",
        (),
        add_context_claim_on_element,
    ),
    (
        "review-probe-35-lead-other-item",
        "a lead about a node that the study does not hold",
        ("lead_claim_subject",),
        lambda b: node(b, "heating_element").update(lead_claim_ids=["body-listed"]),
    ),
    (
        "review-probe-36-lead-four-with-repeat",
        "four leads with a repeat",
        ("lead_claims_limit", "lead_claims_duplicate"),
        lambda b: node(b, "heating_element").update(
            lead_claim_ids=[
                "element-listed",
                "element-maker-claim",
                "element-process-claim",
                "element-listed",
            ]
        ),
    ),
    (
        "review-probe-37-hero-without-lead-field",
        "a hero with no lead field",
        ("hero_without_lead",),
        lambda b: node(b, "heating_element").pop("lead_claim_ids"),
    ),
    (
        "review-probe-38-node-unknown-key",
        "an unknown key on a node",
        ("unknown_field",),
        lambda b: node(b, "heating_element").update(extra=1),
    ),
    (
        "review-probe-39-bundle-unknown-key",
        "an unknown key on the bundle",
        ("unknown_field",),
        lambda b: b.update(foo=1),
    ),
    (
        "review-probe-40-claim-id-case-pair",
        "two claim ids that differ only by case",
        (
            "claim_not_attached",
            "duplicate_id_case",
        ),
        lambda b: b["claims"].append(dict(claim(b, "element-listed"), id="ELEMENT-LISTED")),
    ),
    (
        "review-probe-41-hero-is-product",
        "the product as a hero part",
        (
            "hero_node_kind",
            "hero_without_part",
        ),
        lambda b: b["hero_node_ids"].append("kettle"),
    ),
    (
        "review-probe-42-summary-too-short",
        "a 19-character summary",
        ("summary_length",),
        lambda b: b.update(summary="Short summary here."),
    ),
    (
        "review-probe-43-summary-160",
        "a 160-character summary",
        (),
        lambda b: b.update(summary="A" * 159 + "."),
    ),
    (
        "review-probe-44-summary-161",
        "a 161-character summary",
        ("summary_length",),
        lambda b: b.update(summary="A" * 160 + "."),
    ),
    (
        "review-probe-45-summary-emoji",
        "twenty emoji and a full stop",
        ("text_not_meaningful",),
        lambda b: b.update(summary="\U0001f600" * 20 + "."),
    ),
    (
        "review-probe-46-summary-newline",
        "a line break in the summary",
        (
            "display_control",
            "summary_sentence",
        ),
        lambda b: b.update(summary="A road bicycle study of the parts.\nSecond line here."),
    ),
    (
        "review-probe-47-summary-semicolon",
        "a semicolon in one sentence",
        (),
        lambda b: b.update(summary="A road bicycle study; the frame was traced."),
    ),
    (
        "review-probe-48-summary-nbsp-break",
        "a no-break space before an uppercase letter",
        ("summary_sentence",),
        lambda b: b.update(summary="Seven plants. Two makers were found in the study."),
    ),
    (
        "review-probe-49-summary-em-space-break",
        "an em space before an uppercase letter",
        ("summary_sentence",),
        lambda b: b.update(summary="Seven plants. Two makers were found in the study."),
    ),
    (
        "review-probe-50-summary-entity",
        "an entity in the summary",
        ("display_markup",),
        lambda b: b.update(summary="Road bike &amp; parts traced for the owner."),
    ),
]
# Shapes that are not a bundle object, or that hold a value no JSON text can carry in the hash.
case_raw("bundle-not-an-object", "a JSON list at the top level", ("bundle_type",), "[]\n")
case_raw(
    "text-with-lone-surrogate",
    "a product scope with a lone surrogate escape: canonical JSON cannot encode it",
    ("non_json_value",),
    BASE.read_text(encoding="utf-8").replace("every name and URL", "every name \\ud800 and URL", 1),
)
case(
    "required-array-missing",
    "the sources array is missing",
    (
        "citation_source",
        "manufacturer_status_source",
        "required_array",
        "snapshot_source",
    ),
    lambda b: b.pop("sources"),
)
case(
    "entity-not-an-object",
    "a node that is text, not an object",
    ("entity_type",),
    lambda b: b["nodes"].append("kettle"),
)
case(
    "citations-not-a-list",
    "a claim whose citations are text",
    (
        "citations_array",
        "claim_without_citation",
    ),
    lambda b: claim(b, "lid-listed").update(citations="shop"),
)
case(
    "reference-not-a-list",
    "a place whose node_ids is text",
    (
        "place_orphan",
        "reference_array",
    ),
    lambda b: place(b, "pl-nickel").update(node_ids="nickel"),
)

for probe_name, probe_description, probe_codes, probe_mutation in PROBES:
    case(probe_name, probe_description, probe_codes, probe_mutation)


def materialise(base: Bundle, mutate: Mutation) -> Bundle:
    bundle = copy.deepcopy(base)
    mutate(bundle)
    return bundle


def write_case(item: Case, base: Bundle) -> None:
    folder = CORPUS / item.name
    folder.mkdir(parents=True)
    if item.raw is not None:
        text = item.raw
    else:
        bundle = materialise(base, item.mutate)
        text = json.dumps(bundle, ensure_ascii=False, separators=(",", ":")) + "\n"
    (folder / "bundle.json").write_text(text, encoding="utf-8", newline="\n")
    codes = sorted(set(item.codes))
    expected = {
        "description": item.description,
        "ok": not codes,
        "codes": codes,
    }
    (folder / "expected.json").write_text(
        json.dumps(expected, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n"
    )


def main() -> int:
    names = [item.name for item in CASES]
    if len(names) != len(set(names)):
        duplicates = sorted({name for name in names if names.count(name) > 1})
        print(f"make_corpus: duplicate case names {duplicates}", file=sys.stderr)
        return 1
    base = json.loads(BASE.read_text(encoding="utf-8"))
    if CORPUS.exists():
        shutil.rmtree(CORPUS)
    CORPUS.mkdir(parents=True)
    for item in CASES:
        write_case(item, base)
    shown = CORPUS.relative_to(REPO) if CORPUS.is_relative_to(REPO) else CORPUS
    print(f"make_corpus: wrote {len(CASES)} cases to {shown}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
