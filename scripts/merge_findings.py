#!/usr/bin/env python3
"""Merge research findings into each product bundle (schema 2.1, from a schema 2.0 base).

Each product is a folder under research/ holding a base.json and a meta.json. For every product the
output is a pure function of research/<id>/base.json, meta.json, findings/base-patches.json, the
findings files listed in chapters.json, findings/illustration.json, chapters.json,
verification.json and data/products/<id>/illustration.svg, so re-running reproduces the same bytes.
meta.json holds the catalog fields (number, category, summary, journey titles, revised_at) and the
editorial lead claims of each node (N1 to N7 in scv_validator/rules_v4.py). A folder with no
findings is refused: the merge never builds a bundle from an empty scaffold. Base patches are
applied first, each with a reason. Source records that share a url are merged into one. Snapshots
and claims that fail verification are dropped with everything that depends on them. Colliding or
unresolvable ids stop the run.

Raw verification: when research/<id>/raw is present, every findings snapshot and every patched base
snapshot must be an exact substring of its raw capture. When it is absent (publisher captures are
never committed), the run still checks sha256, quotes and URLs, and prints one line saying raw
verification was skipped. --require-raw makes the absence an error.

The integrity rules R14 to R19, the chain rules E1 to E6, the wording rules G1 and P1, the place
rules L1 and C1, the status rule H1, the conflict rule K1, the line rule I2, the verification rule
V1 and the illustration rules are hard assertions on the merged bundle. E6 refuses a supply line
that rests only on captures marked _unverified. If any fails, every violation is printed with the
file it came from and nothing is written. Every drop, flip, removal and normalisation is printed,
followed by a summary of the merged bundle and the per-hero chain.

--check builds in memory, compares the result with the committed bundle and index, prints a summary
of any difference and exits 1. It writes nothing.

Usage (from the repo root): python3 -I scripts/merge_findings.py [--product ID] [--check]
[--require-raw]"""

from __future__ import annotations

import argparse
import copy
import difflib
import hashlib
import json
import re
import sys
import unicodedata
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Any, NoReturn
from urllib.parse import urlsplit

REPO = Path(__file__).resolve().parents[1]
ID_PATTERN = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,127}")
COUNTRY_PATTERN = re.compile(r"[A-Z]{2}")
FIRM_KINDS = frozenset({"actor", "facility"})
MANUFACTURER_KINDS = frozenset({"manufacturer", "manufacturer_catalog"})
MANUFACTURER_OR_OWNER_KINDS = MANUFACTURER_KINDS | {"owner_anecdote", "owner_statement"}
# R14: sources whose claims must be probable when nothing else supports them.
INDUSTRY_KINDS = frozenset(
    {"industry_reporting", "industry_data", "trade_statistics", "government_data"}
)
# E3: relationships that describe context, never supply. Excluded from chains and arcs.
CONTEXT_SUFFIXES = ("_context", "_context_only")
# E4: the one relationship vocabulary, source = upstream, target = downstream. Each supply
# relationship joins the kinds listed for its source and target. Context relationships end in a
# context suffix (E3) and are not checked here.
SUPPLY_VOCABULARY: dict[str, tuple[frozenset[str], frozenset[str]]] = {
    "makes": (frozenset({"actor"}), frozenset({"component"})),
    "operates_site": (frozenset({"facility"}), frozenset({"actor"})),
    "material_for": (frozenset({"material"}), frozenset({"component", "material"})),
    "supplies": (frozenset({"actor"}), frozenset({"component"})),
    "sells": (frozenset({"actor"}), frozenset({"product"})),
    "part_of": (frozenset({"component"}), frozenset({"product"})),
}
# E5: a product has between this many study chapters (inclusive). Chapters live in chapters.json.
CHAPTER_COUNT = (6, 8)
# G1: a gap title is a question of at most this many characters; a description at most the second.
GAP_TITLE_MAX = 60
GAP_DESCRIPTION_MAX = 220
# P1: prose fields use American spelling (BRITISH_SPELLING is refused) and plain wording that never
# describes the research process (PROSE_WORDS). Quoted text is exempt.
PROSE_WORDS = re.compile(
    r"\bcaptur\w*|\braw (?:line|text|file|capture|page)s?\b|this bundle|\bresearcher\w*|\bsearch\w*"
    r"|\bcrawl\w*|\bHTTP\b|\bPDF\b|\btext lines?\b|\bsnapshots?\b|\bsha256\b|\bwe\b|\bour\b|\bmy\b",
    re.IGNORECASE,
)
BRITISH_SPELLING = re.compile(
    r"\b(?:fibres?|fibreglass|aluminium|tyres?|catalogues?|cent(?:re|res|red)|mould\w*"
    r"|vulcanis\w*|carbonis\w*|stabilis\w*|oxidis\w*|specialis\w*|kilomet(?:re|res)|rigour"
    r"|colours?|labell\w*|programme\w*|analys(?:e|ed|ing)|organis\w*|recognis\w*|realis\w*"
    r"|summaris\w*|minimis\w*|maximis\w*|optimis\w*|utilis\w*|characteris\w*|emphasis(?:e|ed|ing)"
    r"|behaviour\w*|favour\w*|neighbour\w*|travell\w*|modell\w*|cancell\w*|ageing|licence|defence"
    r"|tonnes?|metres?|litres?|sulphur\w*|anodis\w*|normalis\w*|standardis\w*|prioritis\w*"
    r"|centralis\w*|finalis\w*|authoris\w*|categoris\w*|criticis\w*|whilst|amongst|judgement"
    r"|practis(?:e|ed|ing))\b",
    re.IGNORECASE,
)
PROSE_FIRST_PERSON = re.compile(r"\bI\b")
# L1: place labels are "City, Country", "Region, Country" or the country name alone, in American
# English. Country-precision markers carry the bare country name. COUNTRY_NAMES is the full ISO
# 3166-1 alpha-2 table, shared with the gate (scv_validator/iso3166.json).
ISO_TABLE = REPO / "packages" / "validator" / "src" / "scv_validator" / "iso3166.json"
COUNTRY_NAMES: dict[str, str] = dict(json.loads(ISO_TABLE.read_text(encoding="utf-8"))["countries"])
# H1: an inferred or unknown statement says so in its first words.
HONESTY_PREFIX = {"inferred": "An inference:", "unknown": "Unverified:"}
# K1: a conflicting pair shows its disputed values side by side.
CONFLICT_VALUE_MAX = 80
QUOTED = re.compile(r'"[^"]*"|\u201c[^\u201d]*\u201d')
# E1: a facility links to its company with this relationship and nothing else.
SITE_RELATIONSHIP = "operates_site"
YEAR_PATTERN = re.compile(r"\b(?:19|20)\d{2}\b")
ENUMS: dict[str, frozenset[str]] = {
    "tier": frozenset({"cited", "probable"}),
    "status": frozenset(
        {
            "documented",
            "manufacturer_claim",
            "inferred",
            "anecdotal",
            "owner_reported",
            "unknown",
            "industry_typical",
        }
    ),
    "scope": frozenset(
        {
            "published_build",
            "company_context",
            "owner_unit",
            "other_units",
            "industry_context",
        }
    ),
    "source_kind": frozenset(
        {
            "manufacturer",
            "retailer",
            "government",
            "reportage",
            "regulatory_mirror",
            "owner_anecdote",
            "owner_statement",
            "contractor",
            "industry_reporting",
            "manufacturer_catalog",
            "industry_data",
            "trade_statistics",
            "government_data",
        }
    ),
    "node_kind": frozenset({"product", "component", "actor", "facility", "material"}),
    "mode": frozenset({"sea", "air", "road", "rail", "unknown"}),
}

# Schema 2.2 (the shared registry, data/registry). The gate reads the same files in
# scv_validator/registry.py, and the two must agree on the id shapes and the marker.
MAKER_ID = re.compile(r"mk-[a-z0-9]+(?:-[a-z0-9]+)*")
PLACE_ID = re.compile(r"pl-[a-z0-9]+(?:-[a-z0-9]+)*")
REGISTRY_LOCAL = "local"
PLACE_REGISTRY_FIELDS = ("registry_id", "registry", "registry_reason")
NODE_REGISTRY_FIELDS = (
    "registry_id",
    "place_registry_id",
    "registry",
    "registry_reason",
)
# The displayed text rule (display.py): limits in code points, None when a rule of its own applies.
CONTROL_CATEGORIES = frozenset({"Cc", "Cf", "Zl", "Zp"})
TAG_PATTERN = re.compile(r"<[A-Za-z!/?][^<>]*>")
ENTITY_PATTERN = re.compile(r"&(?:[A-Za-z][A-Za-z0-9]*|#[0-9]+|#[xX][0-9A-Fa-f]+);")

COLLECTIONS = (
    "sources",
    "snapshots",
    "nodes",
    "claims",
    "edges",
    "places",
    "processes",
    "routes",
    "gaps",
    "chapters",
)
# Contract key order per record type. Keys listed as optional may be absent.
FIELDS: dict[str, tuple[tuple[str, ...], frozenset[str]]] = {
    "sources": (
        ("id", "title", "publisher", "url", "kind", "retrieved_at"),
        frozenset(),
    ),
    "snapshots": (
        (
            "id",
            "source_id",
            "original_url",
            "capture_method",
            "retrieved_at",
            "content",
            "sha256",
        ),
        frozenset(),
    ),
    "nodes": (
        ("id", "label", "kind", "category", "chain_tier", "claim_ids", "hotspot")
        + NODE_REGISTRY_FIELDS,
        frozenset({"hotspot", *NODE_REGISTRY_FIELDS}),
    ),
    "claims": (
        (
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
        ),
        frozenset({"premise_claim_ids", "conflicts_with"}),
    ),
    "edges": (("id", "source", "target", "relationship", "claim_ids"), frozenset()),
    "places": (
        (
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
        )
        + PLACE_REGISTRY_FIELDS,
        frozenset({"coordinate_note", *PLACE_REGISTRY_FIELDS}),
    ),
    "processes": (
        ("id", "node_id", "order", "title", "summary", "place_id", "claim_ids"),
        frozenset(),
    ),
    "routes": (
        ("id", "from_place_id", "to_place_id", "mode", "node_ids", "claim_ids", "tier"),
        frozenset(),
    ),
    "gaps": (("id", "title", "description", "node_ids"), frozenset()),
    "chapters": (("id", "title", "node_ids", "claim_ids"), frozenset()),
}
CITATION_FIELDS = ("source_id", "snapshot_id", "locator", "quote")
# Schema 2.1 (meta.json and the catalog fields). The gate in scv_validator/rules_v4.py holds the
# same limits; the two are kept equal by tests.
OUTPUT_SCHEMA = "2.2"
SUMMARY_MIN, SUMMARY_MAX = 20, 160
CATEGORY_MAX = 40
JOURNEY_TITLE_MAX = 60
LEAD_CLAIMS_MAX = 3
NUMBER_MAX = 9999
META_KEYS = frozenset(
    {"number", "category", "summary", "summary_facts", "revised_at", "journey", "nodes"}
)
META_REQUIRED = ("number", "category", "summary")
JOURNEY_KEYS = ("explode_title", "overview_title")
META_NODE_KEYS = frozenset({"lead_claim_ids"})
# summary_facts (N8): the one count of candidate sites the summary may state, for one traced part.
SITE_RELATIONSHIP = "operates_site"
SITE_COUNT_WORDS = {
    "zero": 0,
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
    "ten": 10,
    "eleven": 11,
    "twelve": 12,
    "thirteen": 13,
    "fourteen": 14,
    "fifteen": 15,
    "sixteen": 16,
    "seventeen": 17,
    "eighteen": 18,
    "nineteen": 19,
    "twenty": 20,
    "thirty": 30,
    "forty": 40,
    "fifty": 50,
}
_SITE_UNITS = "one|two|three|four|five|six|seven|eight|nine"
# A count of sites: a digit or number word (to fifty-nine), up to two words, then "site(s)".
SITE_MENTION = re.compile(
    rf"(?<![\w-])(\d+|(?:twenty|thirty|forty|fifty)(?:[- ](?:{_SITE_UNITS}))?"
    rf"|{'|'.join(SITE_COUNT_WORDS)})(?![\w-])((?:\s+[A-Za-z][\w-]*){{0,2}}?)\s+sites?\b",
    re.IGNORECASE,
)
# Top-level order of a written bundle. Keys not listed follow in their own order.
TOP_ORDER = (
    "schema_version",
    "id",
    "title",
    "subtitle",
    "number",
    "category",
    "summary",
    "researched_at",
    "revised_at",
    "product_scope",
    "journey",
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
)
NODE_ORDER = (
    "id",
    "label",
    "kind",
    "category",
    "chain_tier",
    "claim_ids",
    "lead_claim_ids",
    "hotspot",
    *NODE_REGISTRY_FIELDS,
)
# The fields the index mirrors from a bundle, when the bundle has them.
INDEX_FIELDS = ("number", "category", "summary", "researched_at", "revised_at")


def fail(message: str) -> NoReturn:
    sys.exit(f"merge_findings: {message}")


def load_json(path: Path) -> Any:
    def no_duplicate_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
        out: dict[str, Any] = {}
        for key, value in pairs:
            if key in out:
                raise ValueError(f"duplicate key {key!r}")
            out[key] = value
        return out

    try:
        text = path.read_text(encoding="utf-8")
        return json.loads(text, object_pairs_hook=no_duplicate_keys)
    except (OSError, ValueError) as exc:
        fail(f"cannot read {path}: {exc}")


class Layout:
    """Where one product's inputs and outputs live under a repository root."""

    def __init__(self, root: Path, product: str) -> None:
        self.root = root
        self.product = product
        self.research = root / "research" / product
        self.base = self.research / "base.json"
        self.findings_dir = self.research / "findings"
        self.base_patches = self.findings_dir / "base-patches.json"
        self.illustration = self.findings_dir / "illustration.json"
        self.chapters = self.research / "chapters.json"
        self.meta = self.research / "meta.json"
        self.verification = self.research / "verification.json"
        self.raw = self.research / "raw"
        self.product_dir = root / "data" / "products" / product
        self.bundle = self.product_dir / "bundle.json"
        self.svg = self.product_dir / "illustration.svg"

    def rel(self, path: Path) -> str:
        try:
            return path.relative_to(self.root).as_posix()
        except ValueError:
            return path.as_posix()


def load_registry(
    root: Path,
) -> tuple[dict[str, dict[str, Any]], dict[str, dict[str, Any]]]:
    """data/registry: the maker and place records by id. scv_validator/registry.py checks the files;
    the merge only reads them, and refuses a file that is not a list of records with unique ids."""
    makers: dict[str, dict[str, Any]] = {}
    places: dict[str, dict[str, Any]] = {}
    for name, target in (("makers.json", makers), ("places.json", places)):
        path = root / "data" / "registry" / name
        if not path.is_file():
            continue
        doc = load_json(path)
        if not isinstance(doc, list):
            fail(f"{path.relative_to(root).as_posix()} must be a list of records")
        for record in doc:
            if not isinstance(record, dict) or not isinstance(record.get("id"), str):
                fail(f"{path.relative_to(root).as_posix()} has a record without an id")
            if record["id"] in target:
                fail(f"{path.relative_to(root).as_posix()} lists {record['id']} twice")
            target[record["id"]] = record
    return makers, places


def product_ids(root: Path, requested: str | None) -> list[str]:
    """Every folder under research/ that has a base.json, or the one product asked for."""
    if requested is not None:
        if not ID_PATTERN.fullmatch(requested):
            fail(f"--product {requested!r} is not a valid product id")
        if not (root / "research" / requested / "base.json").is_file():
            fail(f"research/{requested}/base.json is missing")
        return [requested]
    found = sorted(path.parent.name for path in (root / "research").glob("*/base.json"))
    if not found:
        fail("no product folder under research/ has a base.json")
    return found


def load_chapters(layout: Layout) -> tuple[list[str], list[dict[str, Any]]]:
    """The findings files to merge, in order, and the study chapters, from chapters.json."""
    doc = load_json(layout.chapters)
    if not isinstance(doc, dict) or set(doc) != {"findings_files", "chapters"}:
        fail(f"{layout.rel(layout.chapters)} must have exactly findings_files and chapters")
    names = doc["findings_files"]
    if not isinstance(names, list) or not all(isinstance(n, str) for n in names):
        fail(f"{layout.rel(layout.chapters)} findings_files must be a list of names")
    if len(names) != len(set(names)):
        fail(f"{layout.rel(layout.chapters)} lists a findings file twice")
    chapters = doc["chapters"]
    if not isinstance(chapters, list):
        fail(f"{layout.rel(layout.chapters)} chapters must be a list")
    for index, chapter in enumerate(chapters):
        if not isinstance(chapter, dict) or set(chapter) != {
            "id",
            "title",
            "node_ids",
            "claim_ids",
        }:
            fail(
                f"{layout.rel(layout.chapters)} chapters[{index}] must have id, title, "
                "node_ids, claim_ids"
            )
    return names, chapters


def load_meta(layout: Layout) -> dict[str, Any]:
    """research/<id>/meta.json: the shape is checked here (a stop), and the content by enforce_item.

    A product without its meta file cannot be built, because schema 2.1 requires the catalog fields.
    """
    where = layout.rel(layout.meta)
    if not layout.meta.is_file():
        fail(
            f"{where} is missing: every product needs number, category and summary "
            "(see research/README.md)"
        )
    doc = load_json(layout.meta)
    if not isinstance(doc, dict):
        fail(f"{where} must be a JSON object")
    extra = sorted(set(doc) - META_KEYS)
    if extra:
        fail(f"{where} has keys outside the meta contract: {extra}")
    missing = [key for key in META_REQUIRED if key not in doc]
    if missing:
        fail(f"{where} is missing {missing}")
    number = doc["number"]
    if not isinstance(number, int) or isinstance(number, bool) or not 1 <= number <= NUMBER_MAX:
        fail(f"{where} number must be a positive integer, at most {NUMBER_MAX}")
    for key in ("category", "summary"):
        if not isinstance(doc[key], str):
            fail(f"{where} {key} must be a string")
    if "revised_at" in doc and not isinstance(doc["revised_at"], str):
        fail(f"{where} revised_at must be an ISO-8601 string with a timezone")
    if "summary_facts" in doc:
        facts = doc["summary_facts"]
        sites = facts.get("candidate_sites") if isinstance(facts, dict) else None
        if (
            not isinstance(facts, dict)
            or set(facts) != {"candidate_sites"}
            or not isinstance(sites, dict)
            or set(sites) != {"part", "count"}
            or not isinstance(sites["part"], str)
            or not isinstance(sites["count"], int)
            or isinstance(sites["count"], bool)
            or sites["count"] < 0
        ):
            fail(
                f'{where} summary_facts must be {{"candidate_sites": {{"part": <node id>, '
                '"count": <whole number>}}}}'
            )
    if "journey" in doc:
        journey = doc["journey"]
        if (
            not isinstance(journey, dict)
            or set(journey) != set(JOURNEY_KEYS)
            or not all(isinstance(journey[key], str) for key in JOURNEY_KEYS)
        ):
            fail(f"{where} journey must have exactly explode_title and overview_title")
    nodes = doc.get("nodes", {})
    if not isinstance(nodes, dict):
        fail(f"{where} nodes must be an object keyed by node id")
    for node_id, entry in nodes.items():
        leads = entry.get("lead_claim_ids") if isinstance(entry, dict) else None
        if (
            not isinstance(entry, dict)
            or set(entry) != META_NODE_KEYS
            or not isinstance(leads, list)
            or not all(isinstance(ref, str) for ref in leads)
        ):
            fail(f"{where} nodes.{node_id} must have exactly lead_claim_ids, a list of claim ids")
    return doc


# N2 (the one-sentence rule, shared with scv_validator/sentence.py and schema.ts). A closing
# mark, then optional closing marks, spaces and opening marks, then an uppercase letter, is a break.
# A full stop between two digits and a full stop in a listed abbreviation are not breaks.
SENTENCE_CLOSING = "\"'\u201d\u2019)]"
SENTENCE_OPENING = "\"'\u201c\u2018(["
SENTENCE_ABBREVIATION = re.compile(r"(?<![A-Za-z])(?:vs\.|No\.|Co\.|Inc\.|Ltd\.|St\.|U\.S\.)")
LINE_BREAKS = frozenset("\r\n\u2028\u2029")


def _sentence_space(ch: str) -> bool:
    return ch in "\t\v\f" or unicodedata.category(ch) == "Zs"


def _sentence_break_at(text: str, index: int) -> bool:
    end = len(text)
    while index < end and text[index] in SENTENCE_CLOSING:
        index += 1
    while index < end and _sentence_space(text[index]):
        index += 1
    while index < end and text[index] in SENTENCE_OPENING:
        index += 1
    return index < end and unicodedata.category(text[index]) == "Lu"


def is_one_sentence(text: str) -> bool:
    """One line, ending in a full stop, with no ellipsis and no sentence break inside (N2)."""
    if not text.endswith("."):
        return False
    if any(ch in LINE_BREAKS for ch in text) or "..." in text or "\u2026" in text:
        return False
    exempt: set[int] = set()
    for match in SENTENCE_ABBREVIATION.finditer(text):
        exempt.update(i for i in range(match.start(), match.end()) if text[i] == ".")
    for index, ch in enumerate(text):
        if ch not in ".!?" or index in exempt:
            continue
        decimal = (
            ch == "."
            and 0 < index < len(text) - 1
            and "0" <= text[index - 1] <= "9"
            and "0" <= text[index + 1] <= "9"
        )
        if not decimal and _sentence_break_at(text, index + 1):
            return False
    return True


def display_problem(text: str, limit: int | None) -> str | None:
    """Why a displayed text is not plain, or None (display.py holds the same rule)."""
    if any(unicodedata.category(ch) in CONTROL_CATEGORIES for ch in text):
        return "holds a control, format or line-separator character"
    if text and (unicodedata.category(text[0]) == "Zs" or unicodedata.category(text[-1]) == "Zs"):
        return "starts or ends with a space"
    if TAG_PATTERN.search(text) or ENTITY_PATTERN.search(text):
        return "holds an HTML tag or entity"
    if limit is not None and len(text) > limit:
        return f"is longer than {limit} characters"
    return None


def has_letter_or_digit(text: str) -> bool:
    return re.search(r"[^\W_]", text) is not None


class Ledger:
    """Collects every change the merge makes so the run can be audited."""

    def __init__(self) -> None:
        self.events: dict[str, list[str]] = {}
        self.stripped: dict[str, int] = {}

    def note(self, kind: str, message: str) -> None:
        self.events.setdefault(kind, []).append(message)

    def strip(self, coll: str, keys: list[str]) -> None:
        for key in keys:
            name = f"{coll}.{key}"
            self.stripped[name] = self.stripped.get(name, 0) + 1


class Merge:
    def __init__(self, layout: Layout) -> None:
        self.layout = layout
        self.ledger = Ledger()
        self.raw_available = layout.raw.is_dir()
        self.findings_files, self.chapter_specs = load_chapters(layout)
        self.base = load_json(layout.base)
        if self.base.get("schema_version") != "2.0" or self.base.get("id") != layout.product:
            fail(f"{layout.rel(layout.base)} is not a schema 2.0 bundle with id {layout.product}")
        if not self.findings_files:
            fail(
                f"research/{layout.product} has no findings yet: list the findings files in "
                f"{layout.rel(layout.chapters)} and add them. A scaffold is never built into "
                "a bundle (see docs/CONTRIBUTING.md, Adding a study)"
            )
        self.meta = load_meta(layout)
        self.items: dict[str, list[dict[str, Any]]] = {
            c: copy.deepcopy(self.base.get(c, [])) for c in COLLECTIONS
        }
        self.base_ids: dict[str, set[str]] = {
            c: {r["id"] for r in self.items[c]} for c in COLLECTIONS
        }
        self.new_ids: dict[str, set[str]] = {c: set() for c in COLLECTIONS}
        self.origin: dict[tuple[str, str], str] = {}
        self.raw_paths: dict[str, str] = {}
        self.snapshot_sources: set[str] = set()
        self.dropped_snapshots: dict[str, str] = {}
        self.dropped_claims: dict[str, str] = {}
        self.illustration: dict[str, Any] = {}
        self.violations: list[tuple[str, str]] = []
        self.makers, self.places = load_registry(layout.root)
        self.check_base_shape()

    def origin_of(self, coll: str, record_id: str) -> str:
        return self.origin.get((coll, record_id), self.layout.rel(self.layout.base))

    def fail_at(self, origin: str, message: str, fix: str) -> NoReturn:
        fail(f"{origin}: {message}. Fix: {fix}")

    def fail_record(self, coll: str, record_id: str, message: str, fix: str) -> NoReturn:
        self.fail_at(self.origin_of(coll, record_id), message, fix)

    def violation(self, coll: str, record_id: str, message: str, fix: str) -> tuple[str, str]:
        return (self.origin_of(coll, record_id), f"{message}. Fix: {fix}")

    def check_base_shape(self) -> None:
        """R18 on the base: every record has only contract keys."""
        for coll in COLLECTIONS:
            fields, _ = FIELDS[coll]
            for record in self.base.get(coll, []):
                extra = sorted(set(record) - set(fields))
                if extra:
                    fail(
                        f"base {coll} {record.get('id')} has keys outside the contract: "
                        f"{extra} (R18)"
                    )
                if coll == "claims":
                    for cit in record.get("citations", []):
                        extra = sorted(set(cit) - set(CITATION_FIELDS))
                        if extra:
                            fail(
                                f"base claim {record['id']} citation has keys outside the "
                                f"contract: {extra} (R18)"
                            )

    # ---- lookups -------------------------------------------------------------------------

    def table(self, coll: str) -> dict[str, dict[str, Any]]:
        return {r["id"]: r for r in self.items[coll]}

    def known_ids(self, coll: str) -> set[str]:
        """Ids that exist in the base or were supplied by a findings file, before any drop."""
        return self.base_ids[coll] | self.new_ids[coll]

    def drop(self, coll: str, record_id: str, reason: str) -> None:
        self.items[coll] = [r for r in self.items[coll] if r["id"] != record_id]
        self.ledger.note(
            f"DROP {coll}", f"{record_id}: {reason} [{self.origin_of(coll, record_id)}]"
        )
        if coll == "snapshots":
            self.dropped_snapshots[record_id] = reason
        if coll == "claims":
            self.dropped_claims[record_id] = reason

    # ---- loading -------------------------------------------------------------------------

    def project(self, coll: str, raw: Any, where: str) -> dict[str, Any]:
        if not isinstance(raw, dict):
            fail(f"{where} is not an object")
        fields, optional = FIELDS[coll]
        missing = [f for f in fields if f not in raw and f not in optional]
        if missing:
            fail(f"{where} is missing {missing}")
        extra = sorted(set(raw) - set(fields))
        if extra:
            fail(f"{where} has keys outside the contract: {extra} (R18)")
        record = {f: raw[f] for f in fields if f in raw}
        if coll == "claims":
            record.setdefault("premise_claim_ids", [])
            record.setdefault("conflicts_with", [])
        if not isinstance(record["id"], str) or not ID_PATTERN.fullmatch(record["id"]):
            fail(f"{where} has an invalid id {record['id']!r}")
        return record

    def add_new(self, coll: str, raw: Any, where: str) -> dict[str, Any]:
        record = self.project(coll, raw, where)
        rid = record["id"]
        if rid in self.known_ids(coll):
            holder = self.origin_of(coll, rid)
            fail(
                f"id collision in {coll}: {rid} is already defined in {holder}, and {where} "
                f"repeats "
                f"it. "
                f"Ids of {coll} are unique across base.json and every findings file, so rename one "
                "of them"
            )
        self.new_ids[coll].add(rid)
        self.items[coll].append(record)
        return record

    def load_findings(self) -> None:
        listed = {f"{name}.json" for name in self.findings_files} | {
            self.layout.base_patches.name,
            self.layout.illustration.name,
        }
        for path in sorted(self.layout.findings_dir.glob("*.json")):
            if path.name not in listed:
                fail(f"{self.layout.rel(path)} is not listed in chapters.json findings_files")
        for name in self.findings_files:
            path = self.layout.findings_dir / f"{name}.json"
            if not path.exists():
                fail(f"{self.layout.rel(path)} is missing")
            doc = load_json(path)
            if not isinstance(doc, dict):
                fail(f"{name}.json is not an object")
            extra = sorted(set(doc) - set(COLLECTIONS))
            if extra:
                fail(f"{name}.json has unexpected top-level keys {extra}")
            for coll in COLLECTIONS:
                for index, raw in enumerate(doc.get(coll, [])):
                    origin = self.layout.rel(path)
                    where = f"{origin} {coll}[{index}]"
                    if coll == "snapshots":
                        if not isinstance(raw, dict) or not isinstance(
                            raw.get("raw_text_path"), str
                        ):
                            fail(f"{where} has no raw_text_path")
                        raw = dict(raw)
                        self.raw_paths[raw["id"]] = raw.pop("raw_text_path")
                    record = self.add_new(coll, raw, where)
                    self.origin[(coll, record["id"])] = origin
                    if coll == "snapshots":
                        self.snapshot_sources.add(record["source_id"])
        self.load_illustration()

    def apply_base_patches(self) -> None:
        """Declarative changes to the base bundle, each with a reason, applied before the merge."""
        if not self.layout.base_patches.is_file():
            return
        doc = load_json(self.layout.base_patches)
        origin = self.layout.rel(self.layout.base_patches)
        if not isinstance(doc, dict) or set(doc) != {"patches"}:
            self.fail_at(
                origin,
                "base-patches.json must be an object with only a 'patches' list",
                "use an object containing only a patches list",
            )
        if not isinstance(doc["patches"], list):
            self.fail_at(
                origin,
                "base-patches patches must be a list",
                "use a list of patch objects",
            )
        for index, patch in enumerate(doc["patches"]):
            where = f"{origin} patches[{index}]"
            if not isinstance(patch, dict):
                self.fail_at(
                    where,
                    "patch is not an object",
                    "use an object with op and reason fields",
                )
            reason = patch.get("reason")
            if not isinstance(reason, str) or not reason.strip():
                self.fail_at(
                    where,
                    "patch needs a reason",
                    "add a concise reason for the base-data change",
                )
            op = patch.get("op")
            if op == "set_snapshot":
                allowed = {"op", "snapshot_id", "content", "raw_text_path", "reason"}
                sid = patch.get("snapshot_id")
                if set(patch) != allowed or not isinstance(sid, str):
                    fail(f"{where} must have exactly {sorted(allowed)}")
                if not isinstance(patch["content"], str):
                    self.fail_at(
                        where,
                        "snapshot content must be text",
                        "set content to the exact text captured from the cited source",
                    )
                if not isinstance(patch["raw_text_path"], str):
                    self.fail_at(
                        where,
                        "raw_text_path must be text",
                        "set it to the repository-relative path of the raw capture",
                    )
                if sid not in self.base_ids["snapshots"]:
                    fail(f"{where} patches {sid}, which is not a base snapshot")
                snap = self.table("snapshots")[sid]
                content = patch["content"]
                self.raw_paths[sid] = patch["raw_text_path"]
                probe = {"id": sid, "content": content}
                probe["sha256"] = hashlib.sha256(content.encode("utf-8")).hexdigest()
                reason_text = self.snapshot_problem(probe)
                if reason_text is not None:
                    fail(f"{where}: {reason_text}")
                old = snap["content"]
                snap["content"] = content
                snap["sha256"] = probe["sha256"]
                self.origin[("snapshots", sid)] = self.layout.rel(self.layout.base_patches)
                self.ledger.note(
                    "PATCH snapshot",
                    f"{sid}: {old!r} -> {content!r}; {reason}",
                )
            elif op == "set_citation":
                allowed = {
                    "op",
                    "claim_id",
                    "snapshot_id",
                    "locator",
                    "quote",
                    "reason",
                }
                if set(patch) != allowed:
                    fail(f"{where} must have exactly {sorted(allowed)}")
                claim_id = patch["claim_id"]
                snapshot_id = patch["snapshot_id"]
                if not isinstance(claim_id, str):
                    self.fail_at(
                        where,
                        "claim_id must be text",
                        "set it to the ID of a claim in base.json",
                    )
                if not isinstance(snapshot_id, str):
                    self.fail_at(
                        where,
                        "snapshot_id must be text",
                        "set it to the ID of the base snapshot being cited",
                    )
                if not isinstance(patch["locator"], str):
                    self.fail_at(
                        where,
                        "citation locator must be text",
                        "identify the page section, table, or other location for the quote",
                    )
                if not isinstance(patch["quote"], str):
                    self.fail_at(
                        where,
                        "citation quote must be text",
                        "set quote to an exact passage from the selected snapshot",
                    )
                claim = self.table("claims").get(claim_id)
                if claim is None or claim_id not in self.base_ids["claims"]:
                    fail(f"{where} patches {claim_id}, which is not a base claim")
                matches = [c for c in claim["citations"] if c["snapshot_id"] == snapshot_id]
                if len(matches) != 1:
                    fail(f"{where}: claim {claim_id} has no single citation on {snapshot_id}")
                found = self.table("snapshots").get(snapshot_id)
                if found is None:
                    fail(f"{where}: snapshot {snapshot_id} does not exist")
                if patch["quote"] not in found["content"]:
                    fail(f"{where}: quote is not in the patched snapshot {snapshot_id}")
                cit = matches[0]
                self.origin[("claims", claim_id)] = self.layout.rel(self.layout.base_patches)
                self.ledger.note(
                    "PATCH citation",
                    f"{claim_id}: quote {cit['quote']!r} -> {patch['quote']!r}, "
                    f"locator now {patch['locator']!r}; {reason}",
                )
                cit["quote"] = patch["quote"]
                cit["locator"] = patch["locator"]
            elif op == "set_fields":
                self.patch_fields(where, patch, reason)
            elif op == "remove_record":
                self.patch_remove(where, patch, reason)
            elif op == "set_top":
                self.patch_top(where, patch, reason)
            else:
                fail(f"{where} has unknown op {op!r}")

    def patch_fields(self, where: str, patch: dict[str, Any], reason: str) -> None:
        """Set contract fields on existing base records. Ids and unknown keys are refused."""
        if set(patch) != {"op", "collection", "records", "reason"}:
            fail(f"{where} must have exactly op, collection, records, reason")
        coll = patch["collection"]
        if coll not in COLLECTIONS:
            fail(f"{where} names unknown collection {coll!r}")
        table = self.table(coll)
        for rid, changes in patch["records"].items():
            if rid not in self.base_ids[coll] or rid not in table:
                fail(f"{where} patches {coll} {rid}, which is not a base record")
            bad = sorted((set(changes) - set(FIELDS[coll][0])) | ({"id"} & set(changes)))
            if bad:
                fail(f"{where} sets keys outside the contract for {coll} {rid}: {bad} (R18)")
            table[rid].update(changes)
            self.origin[(coll, rid)] = self.layout.rel(self.layout.base_patches)
            self.ledger.note("PATCH " + coll, f"{rid}: {', '.join(sorted(changes))}; {reason}")

    def patch_remove(self, where: str, patch: dict[str, Any], reason: str) -> None:
        """Remove a base record. Anything that pointed at it is pruned by the normal merge rules."""
        if set(patch) != {"op", "collection", "id", "reason"}:
            fail(f"{where} must have exactly op, collection, id, reason")
        coll, rid = patch["collection"], patch["id"]
        if coll not in COLLECTIONS or rid not in self.base_ids[coll]:
            fail(f"{where} removes {coll} {rid}, which is not a base record")
        self.origin[(coll, rid)] = self.layout.rel(self.layout.base_patches)
        self.drop(coll, rid, f"removed by base patch: {reason}")

    def patch_top(self, where: str, patch: dict[str, Any], reason: str) -> None:
        """Set a top-level base field. Only the product scope may be set this way."""
        if set(patch) != {"op", "field", "value", "reason"} or patch["field"] != "product_scope":
            fail(f"{where} may only set product_scope")
        self.base["product_scope"] = patch["value"]
        self.ledger.note("PATCH top", f"product_scope set; {reason}")

    def verify_base_patches(self) -> None:
        """A patched base snapshot must still be an exact substring of its raw capture."""
        for sid in sorted(self.raw_paths):
            if sid in self.base_ids["snapshots"]:
                snap = self.table("snapshots")[sid]
                reason = self.snapshot_problem(snap)
                if reason is not None:
                    fail(f"patched base snapshot {sid}: {reason}")

    def apply_registry(self) -> None:
        """Fill each registry-named node and place from its record, so a study cannot drift from it.

        A node's label must be its maker's label or one of the record's aliases, and the merged
        label is always the record's. A place takes every value from its record, and the differences
        are printed. An id the registry does not hold is a violation.
        """
        for node in self.items["nodes"]:
            rid = node.get("registry_id")
            if rid is None:
                continue
            origin = self.origin_of("nodes", node["id"])
            record = self.makers.get(rid)
            if record is None:
                self.violations.append(
                    (
                        origin,
                        f"REG node {node['id']} names maker {rid}, not in the registry",
                    )
                )
            elif node["label"] != record["label"]:
                if node["label"] not in record["aliases"]:
                    self.violations.append(
                        (
                            origin,
                            f"REG node {node['id']} label {node['label']!r} is neither "
                            f"{record['label']!r} nor one of its aliases",
                        )
                    )
                self.ledger.note(
                    "REGISTRY label",
                    f"{node['id']}: {node['label']!r} -> {record['label']!r}",
                )
                node["label"] = record["label"]
            place_rid = node.get("place_registry_id")
            if place_rid is not None and place_rid not in self.places:
                self.violations.append(
                    (
                        origin,
                        f"REG node {node['id']} names place {place_rid}, not in the registry",
                    )
                )
        for place in self.items["places"]:
            rid = place.get("registry_id")
            if rid is None:
                continue
            origin = self.origin_of("places", place["id"])
            record = self.places.get(rid)
            if record is None:
                self.violations.append(
                    (
                        origin,
                        f"REG place {place['id']} names {rid}, which the registry does not hold",
                    )
                )
                continue
            for field in (
                "label",
                "country",
                "lat",
                "lon",
                "precision",
                "coordinate_note",
            ):
                if place.get(field) != record[field]:
                    self.ledger.note(
                        "REGISTRY place",
                        f"{place['id']}.{field}: {place.get(field)!r} -> {record[field]!r} ({rid})",
                    )
                    place[field] = record[field]

    def dedupe_sources(self) -> None:
        """Keep one source id per url: the base id if there is one, else the first findings id."""
        kept: dict[str, str] = {}
        repoint: dict[str, str] = {}
        for source in list(self.items["sources"]):
            url = source["url"]
            if url is None:
                continue
            if url not in kept:
                kept[url] = source["id"]
                continue
            keep = kept[url]
            if source["id"] in self.base_ids["sources"] and keep in self.base_ids["sources"]:
                self.ledger.note(
                    "DEDUPE warning",
                    f"base sources {keep} and {source['id']} share a url",
                )
                continue
            if source["id"] in self.base_ids["sources"]:
                keep, drop_id = source["id"], keep
                kept[url] = keep
            else:
                drop_id = source["id"]
            self.items["sources"] = [s for s in self.items["sources"] if s["id"] != drop_id]
            self.new_ids["sources"].discard(drop_id)
            repoint[drop_id] = keep
            self.ledger.note(
                "DEDUPE source", f"{drop_id} has the same url as {keep}; {keep} is kept"
            )
        if not repoint:
            return
        for snap in self.items["snapshots"]:
            snap["source_id"] = repoint.get(snap["source_id"], snap["source_id"])
        for claim in self.items["claims"]:
            for cit in claim["citations"]:
                cit["source_id"] = repoint.get(cit["source_id"], cit["source_id"])
        self.snapshot_sources = {repoint.get(s, s) for s in self.snapshot_sources}

    def load_illustration(self) -> None:
        doc = load_json(self.layout.illustration)
        origin = self.layout.rel(self.layout.illustration)
        if not isinstance(doc, dict):
            self.fail_at(
                origin,
                "illustration.json is not an object",
                "use an object with asset, view_box, parts and hotspots",
            )
        parts = doc.get("parts")
        if not isinstance(parts, list):
            self.fail_at(
                origin,
                "illustration parts must be a list",
                "list one object for each illustrated product or component",
            )
        for index, part in enumerate(parts):
            if not isinstance(part, dict):
                self.fail_at(
                    origin,
                    f"illustration parts[{index}] is not an object",
                    "use an object with node_id, group_id and explode",
                )
        hotspots = doc.get("hotspots", {})
        if not isinstance(hotspots, dict):
            self.fail_at(
                origin,
                "illustration hotspots must be an object keyed by node id",
                "use an object whose keys are node IDs and whose values give x and y",
            )
        for node_id, spot in hotspots.items():
            if not isinstance(spot, dict) or "x" not in spot or "y" not in spot:
                self.fail_at(
                    origin,
                    f"hotspot for {node_id!r} needs x and y coordinates",
                    "add numeric x and y values from 0 to 100",
                )
        self.illustration = doc
        extra = set(doc) - {"asset", "view_box", "parts", "hotspots"}
        self.ledger.strip("illustration", sorted(extra))

    # ---- snapshots and claims ------------------------------------------------------------

    def verify_snapshots(self) -> None:
        sources = self.table("sources")
        for snap in [s for s in self.items["snapshots"] if s["id"] in self.new_ids["snapshots"]]:
            sid = snap["id"]
            source = sources.get(snap["source_id"])
            if source is None:
                fail(f"snapshot {sid} references unknown source {snap['source_id']}")
            reason = self.snapshot_problem(snap)
            if reason is None and snap["original_url"] != source["url"]:
                reason = "original_url differs from its source url"
            if reason is not None:
                self.drop("snapshots", sid, reason)

    def snapshot_problem(self, snap: dict[str, Any]) -> str | None:
        """Why a snapshot's content cannot be trusted, or None.

        The sha256 must match the content. The raw path must stay inside the product's raw folder.
        When the raw folder is present the content must also be an exact substring of its raw file.
        """
        digest = hashlib.sha256(snap["content"].encode("utf-8")).hexdigest()
        if digest != snap["sha256"]:
            return "sha256 does not match the UTF-8 content"
        raw_rel = self.raw_paths[snap["id"]]
        raw_path = (self.layout.root / raw_rel).resolve()
        if not raw_path.is_relative_to(self.layout.raw.resolve()):
            return f"raw_text_path {raw_rel} is outside {self.layout.rel(self.layout.raw)}"
        if not self.raw_available:
            return None
        if not raw_path.is_file():
            return f"raw file {raw_rel} is missing"
        try:
            raw_text = raw_path.read_bytes().decode("utf-8")
        except UnicodeDecodeError:
            return f"raw file {raw_rel} is not UTF-8"
        if snap["content"] not in raw_text:
            return f"content is not an exact substring of {raw_rel}"
        return None

    def verify_claims(self) -> None:
        snapshots = self.table("snapshots")
        claim_ids = self.known_ids("claims")
        for claim in [c for c in self.items["claims"] if c["id"] in self.new_ids["claims"]]:
            cid = claim["id"]
            if not isinstance(claim["subject_id"], str) or claim[
                "subject_id"
            ] not in self.known_ids("nodes"):
                self.fail_record(
                    "claims",
                    cid,
                    f"claim {cid} has unknown subject {claim['subject_id']!r}",
                    "set subject_id to a node defined in the base bundle or a listed findings file",
                )
            citations = claim["citations"]
            if not isinstance(citations, list):
                self.fail_record(
                    "claims",
                    cid,
                    f"claim {cid} citations must be a list",
                    "use a list of citation objects",
                )
            if not citations and claim["status"] != "unknown":
                self.fail_record(
                    "claims",
                    cid,
                    f"claim {cid} has no citations: every status except unknown needs at least one",
                    "add a source citation, or use status 'unknown' for a claim with no "
                    "supporting source",
                )
            reasons: list[str] = []
            for citation in citations:
                if not isinstance(citation, dict) or any(
                    f not in citation for f in CITATION_FIELDS
                ):
                    self.fail_record(
                        "claims",
                        cid,
                        f"claim {cid} has a citation without {list(CITATION_FIELDS)}",
                        "add source_id, snapshot_id, locator and quote to the citation",
                    )
                extra = sorted(set(citation) - set(CITATION_FIELDS))
                if extra:
                    self.fail_record(
                        "claims",
                        cid,
                        f"claim {cid} citation has keys outside the contract: {extra} (R18)",
                        "remove citation fields not defined by the contract",
                    )
                if not isinstance(citation["source_id"], str) or citation[
                    "source_id"
                ] not in self.known_ids("sources"):
                    self.fail_record(
                        "claims",
                        cid,
                        f"claim {cid} cites unknown source {citation['source_id']!r}",
                        "define that source in a listed findings file or correct source_id",
                    )
                snapshot_id = citation["snapshot_id"]
                snap = snapshots.get(snapshot_id) if isinstance(snapshot_id, str) else None
                if snap is None:
                    if isinstance(snapshot_id, str) and snapshot_id in self.dropped_snapshots:
                        reasons.append(f"cites dropped snapshot {snapshot_id}")
                        continue
                    self.fail_record(
                        "claims",
                        cid,
                        f"claim {cid} cites unknown snapshot {snapshot_id!r}",
                        "define that snapshot in a listed findings file or correct snapshot_id",
                    )
                if snap["source_id"] != citation["source_id"]:
                    self.fail_record(
                        "claims",
                        cid,
                        f"claim {cid} cites snapshot {snap['id']} under the wrong source",
                        f"set source_id to {snap['source_id']!r}, the source that owns "
                        "the snapshot",
                    )
                if not isinstance(citation["quote"], str):
                    self.fail_record(
                        "claims",
                        cid,
                        f"claim {cid} citation quote must be text",
                        "set quote to an exact text passage from the snapshot",
                    )
                if citation["quote"] not in snap["content"]:
                    reasons.append(f"quote is not a substring of snapshot {snap['id']}")
            for field in ("premise_claim_ids", "conflicts_with"):
                refs = claim[field]
                if not isinstance(refs, list):
                    self.fail_record(
                        "claims",
                        cid,
                        f"claim {cid} {field} must be a list",
                        "use a list of claim IDs",
                    )
                for other in refs:
                    if not isinstance(other, str) or other not in claim_ids:
                        self.fail_record(
                            "claims",
                            cid,
                            f"claim {cid} references unknown claim {other!r} in {field}",
                            "define the referenced claim in the base bundle or a listed "
                            "findings file, or remove the reference",
                        )
            if reasons:
                self.drop("claims", cid, "; ".join(reasons))

    def cascade_claims(self) -> None:
        """Drop inferences whose premises were dropped, then unlink conflicts to dropped claims."""
        changed = True
        while changed:
            changed = False
            alive = {c["id"] for c in self.items["claims"]}
            for claim in list(self.items["claims"]):
                gone = [p for p in claim["premise_claim_ids"] if p not in alive]
                if gone and claim["id"] in self.new_ids["claims"]:
                    self.drop("claims", claim["id"], f"premise {gone[0]} was dropped")
                    changed = True
                    alive.discard(claim["id"])
        alive = {c["id"] for c in self.items["claims"]}
        for claim in self.items["claims"]:
            kept = [c for c in claim["conflicts_with"] if c in alive]
            if kept != claim["conflicts_with"]:
                self.ledger.note(
                    "UNLINK conflict", f"{claim['id']}: links to dropped claims removed"
                )
                claim["conflicts_with"] = kept

    def normalise_claims(self) -> None:
        sources = self.table("sources")
        for claim in self.items["claims"]:
            if claim["id"] not in self.new_ids["claims"]:
                continue
            cid = claim["id"]
            for field in ("tier", "status", "scope"):
                if not isinstance(claim[field], str) or claim[field] not in ENUMS[field]:
                    allowed = ", ".join(sorted(ENUMS[field]))
                    self.fail_record(
                        "claims",
                        cid,
                        f"claim {cid} has invalid {field} {claim[field]!r}",
                        f"set {field} to one of: {allowed}",
                    )
            kinds = {sources[c["source_id"]]["kind"] for c in claim["citations"]}
            if claim["tier"] == "probable":
                if claim["status"] != "industry_typical" or claim["scope"] != "industry_context":
                    self.ledger.note(
                        "NORMALISE probable",
                        f"{cid}: status {claim['status']} / scope {claim['scope']} set to "
                        "industry_typical / industry_context",
                    )
                    claim["status"] = "industry_typical"
                    claim["scope"] = "industry_context"
                continue
            if claim["status"] == "industry_typical" or claim["scope"] == "industry_context":
                self.fail_record(
                    "claims",
                    cid,
                    f"claim {cid} is cited but carries industry-level status or scope",
                    "use tier 'probable' for industry evidence, or use a cited-compatible "
                    "status and scope",
                )
            if claim["status"] == "manufacturer_claim" and not kinds & MANUFACTURER_KINDS:
                self.ledger.note(
                    "NORMALISE status",
                    f"{cid}: manufacturer_claim -> documented; cited sources are "
                    f"{', '.join(sorted(kinds))}, not a manufacturer",
                )
                claim["status"] = "documented"
            if claim["status"] == "documented" and kinds and kinds <= MANUFACTURER_OR_OWNER_KINDS:
                self.fail_record(
                    "claims",
                    cid,
                    f"claim {cid} is documented only by manufacturer or owner sources",
                    "use manufacturer_claim for a manufacturer source or owner_reported "
                    "for an owner source",
                )

    def mirror_conflicts(self) -> None:
        """Add the reverse conflict link wherever a claim names another claim."""
        by_id = {c["id"]: c for c in self.items["claims"]}
        for claim in self.items["claims"]:
            for other_id in claim["conflicts_with"]:
                other = by_id[other_id]
                if claim["id"] not in other["conflicts_with"]:
                    other["conflicts_with"].append(claim["id"])
                    self.ledger.note(
                        "RECIPROCAL conflict",
                        f"{other_id} now lists {claim['id']} back",
                    )

    # ---- nodes, edges, places, processes, routes, gaps, chapters -------------------------

    def attach_claims(self) -> None:
        alive = {c["id"] for c in self.items["claims"]}
        for node in self.items["nodes"]:
            if node["id"] in self.new_ids["nodes"]:
                for ref in node["claim_ids"]:
                    if ref not in self.known_ids("claims"):
                        fail(f"node {node['id']} references unknown claim {ref}")
            node["claim_ids"] = [c for c in node["claim_ids"] if c in alive]
        nodes = self.table("nodes")
        for claim in self.items["claims"]:
            subject = nodes[claim["subject_id"]]
            if claim["id"] not in subject["claim_ids"]:
                subject["claim_ids"].append(claim["id"])
                self.ledger.note("ATTACH", f"{claim['id']} to node {subject['id']}")
        for node in list(self.items["nodes"]):
            if node["id"] in self.new_ids["nodes"] and not node["claim_ids"]:
                self.drop("nodes", node["id"], "no claim left to support it")

    def prune(self) -> None:
        """Remove dangling references and drop records whose required parts are gone."""
        changed = True
        while changed:
            changed = False
            before = sum(len(v) for v in self.items.values())
            self.prune_once()
            changed = before != sum(len(v) for v in self.items.values())

    def prune_once(self) -> None:
        nodes = {n["id"] for n in self.items["nodes"]}
        claims = {c["id"] for c in self.items["claims"]}
        places = {p["id"] for p in self.items["places"]}
        new = self.new_ids

        live_snapshot_sources = {s["source_id"] for s in self.items["snapshots"]}
        for source in list(self.items["sources"]):
            if source["id"] in self.snapshot_sources and source["id"] not in live_snapshot_sources:
                self.drop("sources", source["id"], "all its snapshots were dropped")

        for edge in list(self.items["edges"]):
            if any(e not in nodes for e in (edge["source"], edge["target"])):
                self.drop("edges", edge["id"], "an endpoint node was dropped")
                continue
            kept = [c for c in edge["claim_ids"] if c in claims]
            if not kept:
                self.drop("edges", edge["id"], "no claim left")
                continue
            edge["claim_ids"] = kept

        for place in self.items["places"]:
            place["node_ids"] = [n for n in place["node_ids"] if n in nodes]
            place["claim_ids"] = [c for c in place["claim_ids"] if c in claims]
        for place in list(self.items["places"]):
            if place["id"] in new["places"] and not (place["node_ids"] and place["claim_ids"]):
                self.drop("places", place["id"], "no node or claim left")
        places = {p["id"] for p in self.items["places"]}
        place_claims = {p["id"]: set(p["claim_ids"]) for p in self.items["places"]}

        for step in list(self.items["processes"]):
            if step["node_id"] not in nodes:
                self.drop("processes", step["id"], "its node was dropped")
                continue
            step["claim_ids"] = [c for c in step["claim_ids"] if c in claims]
            if not step["claim_ids"]:
                self.drop("processes", step["id"], "no claim left")
                continue
            if step["place_id"] is not None and step["place_id"] not in places:
                self.ledger.note("UNLINK place", f"process {step['id']}: place removed")
                step["place_id"] = None

        for route in list(self.items["routes"]):
            if route["id"] not in new["routes"]:
                continue
            ends = (route["from_place_id"], route["to_place_id"])
            if any(e not in places for e in ends):
                self.drop("routes", route["id"], "an endpoint place was dropped")
                continue
            route["node_ids"] = [n for n in route["node_ids"] if n in nodes]
            route["claim_ids"] = [c for c in route["claim_ids"] if c in claims]
            if not route["node_ids"] or not route["claim_ids"]:
                self.drop("routes", route["id"], "no node or claim left")
                continue
            unnamed = [end for end in ends if not place_claims[end] & set(route["claim_ids"])]
            if unnamed:
                self.drop(
                    "routes",
                    route["id"],
                    f"no route claim names endpoint place {unnamed[0]}; the lane is not backed",
                )

        for gap in list(self.items["gaps"]):
            gap["node_ids"] = [n for n in gap["node_ids"] if n in nodes]
            if gap["id"] in new["gaps"] and not gap["node_ids"]:
                self.drop("gaps", gap["id"], "no node left")

        for chapter in list(self.items["chapters"]):
            chapter["node_ids"] = [n for n in chapter["node_ids"] if n in nodes]
            chapter["claim_ids"] = [c for c in chapter["claim_ids"] if c in claims]
            if not chapter["node_ids"] or not chapter["claim_ids"]:
                self.drop("chapters", chapter["id"], "no node or claim left")

    def check_references(self) -> None:
        """Every reference left after pruning must point at a live record."""
        nodes = {n["id"] for n in self.items["nodes"]}
        places = {p["id"] for p in self.items["places"]}
        claims = {c["id"] for c in self.items["claims"]}
        checks = (
            [("edge", e, ("source", "target"), nodes) for e in self.items["edges"]]
            + [("process", s, ("node_id",), nodes) for s in self.items["processes"]]
            + [("route", r, ("from_place_id", "to_place_id"), places) for r in self.items["routes"]]
            + [("gap", g, ("node_ids",), nodes) for g in self.items["gaps"]]
            + [("chapter", c, ("node_ids",), nodes) for c in self.items["chapters"]]
        )
        for kind, record, keys, live in checks:
            for key in keys:
                values = record[key] if isinstance(record[key], list) else [record[key]]
                for value in values:
                    if value is not None and (not isinstance(value, str) or value not in live):
                        coll = {
                            "edge": "edges",
                            "process": "processes",
                            "route": "routes",
                            "gap": "gaps",
                            "chapter": "chapters",
                        }[kind]
                        self.fail_record(
                            coll,
                            record["id"],
                            f"{kind} {record['id']} references a missing {key} {value!r}",
                            f"correct {key} to an existing record ID or remove this {kind}",
                        )
        claim_owners = (
            [("processes", owner) for owner in self.items["processes"]]
            + [("routes", owner) for owner in self.items["routes"]]
            + [("edges", owner) for owner in self.items["edges"]]
        )
        for coll, claim_owner in claim_owners:
            for cid in claim_owner["claim_ids"]:
                if not isinstance(cid, str) or cid not in claims:
                    self.fail_record(
                        coll,
                        claim_owner["id"],
                        f"{claim_owner['id']} references a missing claim {cid!r}",
                        "attach an existing claim ID or remove the unsupported record",
                    )

    def normalise_edges(self) -> None:
        nodes = self.table("nodes")
        claims = self.table("claims")
        for edge in self.items["edges"]:
            src, tgt = nodes[edge["source"]], nodes[edge["target"]]
            upstream_tier, downstream_tier = src["chain_tier"], tgt["chain_tier"]
            if (
                isinstance(upstream_tier, int)
                and isinstance(downstream_tier, int)
                and upstream_tier < downstream_tier
            ):
                edge["source"], edge["target"] = edge["target"], edge["source"]
                self.ledger.note(
                    "FLIP edge",
                    f"{edge['id']}: {tgt['id']} -> {src['id']} (source must be upstream)",
                )
            for claim_id in edge["claim_ids"]:
                if claims[claim_id]["subject_id"] not in (
                    edge["source"],
                    edge["target"],
                ):
                    fail(
                        f"edge {edge['id']} links claim {claim_id} whose subject is not an endpoint"
                    )
        self.prune()
        self.reject_probable_firm_edges()

    def reject_probable_firm_edges(self) -> None:
        """R10 (D3): an edge with any probable claim may not join an actor or facility."""
        nodes = self.table("nodes")
        claims = self.table("claims")
        for edge in self.items["edges"]:
            touches = {
                nodes[edge["source"]]["kind"],
                nodes[edge["target"]]["kind"],
            } & FIRM_KINDS
            probable = [c for c in edge["claim_ids"] if claims[c]["tier"] == "probable"]
            if touches and probable:
                self.violations.append(
                    (
                        self.origin_of("edges", edge["id"]),
                        f"R10 edge {edge['id']} joins an actor or facility but carries "
                        f"probable claim(s) {', '.join(probable)}",
                    )
                )

    def normalise_routes(self) -> None:
        claims = self.table("claims")
        for route in self.items["routes"]:
            if not isinstance(route["mode"], str) or route["mode"] not in ENUMS["mode"]:
                allowed = ", ".join(sorted(ENUMS["mode"]))
                self.fail_record(
                    "routes",
                    route["id"],
                    f"route {route['id']} has invalid mode {route['mode']!r}",
                    f"set mode to one of: {allowed}, or remove the route if its mode is unknown",
                )
            all_cited = all(claims[c]["tier"] == "cited" for c in route["claim_ids"])
            tier = "cited" if all_cited else "probable"
            if route["tier"] != tier:
                self.ledger.note("ROUTE tier", f"{route['id']}: {route['tier']} -> {tier} (D2)")
                route["tier"] = tier

    def normalise_places(self) -> None:
        claims = self.table("claims")
        for place in self.items["places"]:
            if not isinstance(place["country"], str) or place["country"] not in COUNTRY_NAMES:
                self.violations.append(
                    self.violation(
                        "places",
                        place["id"],
                        f"place {place['id']} has country {place['country']!r}, which is not an "
                        "ISO 3166-1 alpha-2 code in "
                        "packages/validator/src/scv_validator/iso3166.json (rule R5)",
                        "use the ISO country code for the country where the place is located",
                    )
                )
            if (
                not isinstance(place["lat"], (int, float))
                or isinstance(place["lat"], bool)
                or not isinstance(place["lon"], (int, float))
                or isinstance(place["lon"], bool)
                or not (-90 <= place["lat"] <= 90 and -180 <= place["lon"] <= 180)
            ):
                self.fail_record(
                    "places",
                    place["id"],
                    f"place {place['id']} has coordinates outside the valid range",
                    "set latitude from -90 to 90 and longitude from -180 to 180 using "
                    "the cited location",
                )
            only_probable = all(claims[c]["tier"] == "probable" for c in place["claim_ids"])
            if only_probable and place["precision"] == "city" and place.get("registry_id"):
                self.violations.append(
                    self.violation(
                        "places",
                        place["id"],
                        f"R13 place {place['id']} is registry place {place['registry_id']} at city "
                        "precision, but only probable claims reach it",
                        "change precision to region or country unless a cited source "
                        "supports the city",
                    )
                )
            elif only_probable and place["precision"] == "city":
                note = place.get("coordinate_note", "").rstrip().rstrip(".")
                place["precision"] = "country"
                place["coordinate_note"] = (
                    f"{note}; precision lowered to country because its only evidence is "
                    "industry-level and names no city."
                )
                self.ledger.note("R13 precision", f"{place['id']}: city -> country")

    def check_processes(self) -> None:
        seen: set[tuple[str, int]] = set()
        for step in self.items["processes"]:
            key = (step["node_id"], step["order"])
            if not isinstance(step["order"], int) or step["order"] < 1:
                self.fail_record(
                    "processes",
                    step["id"],
                    f"process {step['id']} has an invalid order",
                    "use a positive integer order unique among this node’s process steps",
                )
            if key in seen:
                self.fail_record(
                    "processes",
                    step["id"],
                    f"process order {step['order']} repeats for node {step['node_id']}",
                    "assign each process step for this node a different positive integer order",
                )
            seen.add(key)

    def build_chapters(self) -> None:
        nodes = self.known_ids("nodes")
        claims = self.known_ids("claims")
        origin = self.layout.rel(self.layout.chapters)
        for chapter in self.chapter_specs:
            if chapter["id"] in self.known_ids("chapters"):
                fail(f"id collision in chapters: {chapter['id']}")
            entry = copy.deepcopy(chapter)
            self.origin[("chapters", chapter["id"])] = origin
            for key, known in (("node_ids", nodes), ("claim_ids", claims)):
                for ref in entry[key]:
                    if ref not in known:
                        self.violations.append(
                            (
                                origin,
                                f"chapter {chapter['id']} {key} entry {ref} is not in the bundle",
                            )
                        )
            self.new_ids["chapters"].add(chapter["id"])
            self.items["chapters"].append(entry)

    # ---- illustration and top level ------------------------------------------------------

    def apply_illustration(self) -> dict[str, Any]:
        origin = self.layout.rel(self.layout.illustration)
        nodes = self.table("nodes")
        try:
            svg = self.layout.svg.read_text(encoding="utf-8")
        except OSError as exc:
            self.fail_at(
                origin,
                f"cannot read illustration SVG {self.layout.rel(self.layout.svg)}: {exc}",
                "restore the product SVG beside the bundle and ensure it is readable",
            )
        parts: list[dict[str, Any]] = []
        groups: set[str] = set()
        for index, part in enumerate(self.illustration.get("parts", [])):
            node_id = part.get("node_id")
            node = nodes.get(node_id) if isinstance(node_id, str) else None
            if node is None or node["kind"] not in ("product", "component"):
                self.fail_at(
                    origin,
                    f"illustration part {index} references a node that is not product or component",
                    "set node_id to an existing product or component node",
                )
            group = part.get("group_id")
            if not isinstance(group, str) or group in groups:
                self.fail_at(
                    origin,
                    f"illustration part {index} has a missing or duplicate group_id",
                    "give each illustrated part a distinct group_id",
                )
            if f'id="{group}"' not in svg:
                self.fail_at(
                    origin,
                    f"group_id {group} is not an id in {self.layout.rel(self.layout.svg)}",
                    "use a group ID present in the product SVG, or update the SVG to "
                    "include that group",
                )
            explode = part.get("explode", {})
            if not isinstance(explode, dict):
                self.fail_at(
                    origin,
                    f"illustration part {index} explode must be an object",
                    "set explode to an object with numeric dx and dy values",
                )
            if not isinstance(explode.get("dx"), (int, float)) or not isinstance(
                explode.get("dy"), (int, float)
            ):
                self.fail_at(
                    origin,
                    f"illustration part {index} has a non-numeric explode",
                    "set both explode.dx and explode.dy to numbers",
                )
            groups.add(group)
            parts.append(
                {
                    "node_id": part["node_id"],
                    "group_id": group,
                    "explode": {"dx": explode["dx"], "dy": explode["dy"]},
                }
            )
        hotspots = self.illustration.get("hotspots", {})
        for node_id, spot in hotspots.items():
            node = nodes.get(node_id)
            if node is None:
                self.fail_at(
                    origin,
                    f"hotspot for unknown node {node_id}",
                    "use an existing node ID or remove the hotspot",
                )
            x, y = spot["x"], spot["y"]
            if not all(
                isinstance(v, (int, float)) and not isinstance(v, bool) and 0 <= v <= 100
                for v in (x, y)
            ):
                self.fail_at(
                    origin,
                    f"hotspot for {node_id} is outside 0 to 100",
                    "set numeric x and y coordinates from 0 to 100",
                )
            node["hotspot"] = {"x": x, "y": y}
        view_box = self.illustration.get("view_box")
        asset = self.illustration.get("asset")
        if (
            not isinstance(asset, str)
            or not asset
            or "/" in asset
            or "\\" in asset
            or asset in {".", ".."}
        ):
            self.fail_at(
                origin,
                "illustration asset must be a bare file name",
                "set asset to the SVG file name beside bundle.json, without a path",
            )
        if (
            not isinstance(view_box, list)
            or len(view_box) != 2
            or any(not isinstance(v, (int, float)) or v <= 0 for v in view_box)
        ):
            self.fail_at(
                origin,
                "illustration view_box must be two positive numbers",
                "set view_box to [width, height] using two positive numbers",
            )
        self.ledger.note("ILLUSTRATION", f"{len(parts)} parts, {len(hotspots)} hotspots applied")
        return {"asset": asset, "view_box": view_box, "parts": parts}

    def apply_meta_leads(self) -> None:
        """Set each node's lead claims from meta.json. A node the bundle lacks is a violation."""
        origin = self.layout.rel(self.layout.meta)
        nodes = self.table("nodes")
        for node_id, entry in self.meta.get("nodes", {}).items():
            node = nodes.get(node_id)
            if node is None:
                self.violations.append(
                    (
                        origin,
                        f"N5 meta names node {node_id}, which the bundle does not hold",
                    )
                )
                continue
            node["lead_claim_ids"] = list(entry["lead_claim_ids"])
        self.ledger.note(
            "META",
            f"number {self.meta['number']}, category {self.meta['category']!r}; lead claims "
            f"listed for {len(self.meta.get('nodes', {}))} node(s)",
        )

    def latest_snapshot_time(self) -> str:
        latest_text = ""
        latest_value: datetime | None = None
        for snap in self.items["snapshots"]:
            when = datetime.fromisoformat(snap["retrieved_at"])
            if when.tzinfo is None:
                fail(f"snapshot {snap['id']} has no timezone")
            if latest_value is None or when > latest_value:
                latest_value, latest_text = when, snap["retrieved_at"]
        return latest_text

    # ---- verification of the final bundle ------------------------------------------------

    def verify_final(self, bundle: dict[str, Any]) -> None:
        problems: list[str] = []
        ids = {c: [r["id"] for r in bundle[c]] for c in COLLECTIONS}
        for coll, values in ids.items():
            if len(values) != len(set(values)):
                problems.append(f"duplicate ids in {coll}")
        nodes = {n["id"]: n for n in bundle["nodes"]}
        claims = {c["id"]: c for c in bundle["claims"]}
        sources = {s["id"]: s for s in bundle["sources"]}
        snapshots = {s["id"]: s for s in bundle["snapshots"]}
        places = {p["id"]: p for p in bundle["places"]}
        for snap in snapshots.values():
            if snap["original_url"] != sources[snap["source_id"]]["url"]:
                problems.append(f"snapshot {snap['id']} url differs from source")
            if hashlib.sha256(snap["content"].encode("utf-8")).hexdigest() != snap["sha256"]:
                problems.append(f"snapshot {snap['id']} sha256 mismatch")
        for claim in claims.values():
            if claim["subject_id"] not in nodes:
                problems.append(f"claim {claim['id']} subject unknown")
            elif claim["id"] not in nodes[claim["subject_id"]]["claim_ids"]:
                problems.append(f"claim {claim['id']} not attached to its subject")
            if (claim["tier"] == "probable") != (claim["status"] == "industry_typical"):
                problems.append(f"claim {claim['id']} tier/status disagree")
            if (claim["tier"] == "probable") != (claim["scope"] == "industry_context"):
                problems.append(f"claim {claim['id']} tier/scope disagree")
            if claim["tier"] == "probable" and nodes[claim["subject_id"]]["kind"] in FIRM_KINDS:
                problems.append(f"probable claim {claim['id']} pinned on a firm")
            for cit in claim["citations"]:
                snap = snapshots.get(cit["snapshot_id"])
                if snap is None or cit["quote"] not in snap["content"]:
                    problems.append(f"claim {claim['id']} quote does not verify")
                elif cit["source_id"] != snap["source_id"]:
                    problems.append(f"claim {claim['id']} citation source mismatch")
            for other_id in claim["conflicts_with"]:
                if other_id not in claims or claim["id"] not in claims[other_id]["conflicts_with"]:
                    problems.append(f"conflict {claim['id']} <-> {other_id} not reciprocal")
            for other_id in claim["premise_claim_ids"]:
                if other_id not in claims:
                    problems.append(f"claim {claim['id']} premise {other_id} unknown")
        for node in nodes.values():
            if node["kind"] not in ENUMS["node_kind"]:
                problems.append(f"node {node['id']} kind invalid")
            tier: Any = node["chain_tier"]
            tier_rules: dict[str, set[int | None]] = {
                "product": {0},
                "component": {1},
                "material": {3},
                "facility": {2, 3},
                "actor": {0, 1, 2, 3, None},
            }
            if tier not in tier_rules[node["kind"]]:
                problems.append(f"node {node['id']} chain_tier {tier} invalid for {node['kind']}")
            for ref in node["claim_ids"]:
                if ref not in claims:
                    problems.append(f"node {node['id']} references unknown claim {ref}")
        for place in places.values():
            for node_id in place["node_ids"]:
                if node_id not in nodes:
                    problems.append(f"place {place['id']} references unknown node {node_id}")
        for edge in bundle["edges"]:
            for end in (edge["source"], edge["target"]):
                if end not in nodes:
                    problems.append(f"edge {edge['id']} endpoint {end} unknown")
            if not edge["claim_ids"]:
                problems.append(f"edge {edge['id']} has no claim")
        for route in bundle["routes"]:
            if route["from_place_id"] not in places or route["to_place_id"] not in places:
                problems.append(f"route {route['id']} endpoint place unknown")
            if route["from_place_id"] == route["to_place_id"]:
                problems.append(f"route {route['id']} joins a place to itself")
            expected = (
                "cited"
                if all(claims[c]["tier"] == "cited" for c in route["claim_ids"])
                else "probable"
            )
            if route["tier"] != expected:
                problems.append(f"route {route['id']} tier should be {expected}")
        for hero in bundle["hero_node_ids"]:
            if hero not in nodes or nodes[hero]["kind"] != "component":
                problems.append(f"hero {hero} is not a component node")
        for part in bundle["illustration"]["parts"]:
            if part["node_id"] not in nodes:
                problems.append(f"illustration part node {part['node_id']} unknown")
        for node in nodes.values():
            spot = node.get("hotspot")
            if spot is not None and not all(0 <= spot[axis] <= 100 for axis in ("x", "y")):
                problems.append(f"hotspot of {node['id']} out of range")
        if problems:
            fail("final bundle failed its own checks:\n  " + "\n  ".join(problems))

    def check_verification(self) -> None:
        """V1: verification.json names the sources re-checked on the last run. A source whose
        re-check failed must be present under the same url, and every snapshot it supplies must
        carry an _unverified capture method, so a failed re-check can never pass as evidence."""
        if not self.layout.verification.is_file():
            return
        origin = self.layout.rel(self.layout.verification)
        doc = load_json(self.layout.verification)
        entries = doc.get("sources") if isinstance(doc, dict) else None
        if not isinstance(entries, list):
            fail(f"{origin} must be an object with a sources list")
        sources = {s["id"]: s for s in self.items["sources"]}
        for entry in entries:
            if not isinstance(entry, dict) or not isinstance(entry.get("verified"), bool):
                fail(f"{origin} has an entry without a boolean verified")
            sid = entry.get("source_id")
            source = sources.get(sid)
            if source is None:
                self.violations.append(
                    (
                        origin,
                        f"V1 verification lists source {sid}, which the bundle does not hold",
                    )
                )
                continue
            if entry.get("url") != source["url"]:
                self.violations.append(
                    (
                        origin,
                        f"V1 verification of {sid} names a url the source does not hold",
                    )
                )
            if entry["verified"]:
                continue
            for snap in self.items["snapshots"]:
                if snap["source_id"] == sid and not snap["capture_method"].endswith("_unverified"):
                    self.violations.append(
                        (
                            origin,
                            f"V1 source {sid} failed re-verification but snapshot {snap['id']} "
                            "is not marked _unverified",
                        )
                    )

    # ---- assembly ------------------------------------------------------------------------

    # ---- integrity assertions on the merged bundle --------------------------------------

    def enforce(self, bundle: dict[str, Any]) -> list[tuple[str, str]]:
        """R14 to R19 and E1 to E3 as hard assertions. Returns (origin file, message) pairs."""
        out: list[tuple[str, str]] = list(self.violations)

        def add(coll: str, record_id: str, message: str) -> None:
            fixes = {
                "claims": "correct the statement, scope, status and citation so they agree",
                "places": "correct the label, country, coordinates, precision or note using "
                "the cited location",
                "processes": "correct the step order, part link and cited description",
                "routes": "correct the route mode, endpoints and cited claims, or remove "
                "the unsupported route",
            }
            fix = fixes.get(coll)
            if fix is not None and "Fix:" not in message:
                message = f"{message}. Fix: {fix}"
            out.append((self.origin_of(coll, record_id), message))

        nodes = {n["id"]: n for n in bundle["nodes"]}
        claims = {c["id"]: c for c in bundle["claims"]}
        sources = {s["id"]: s for s in bundle["sources"]}
        places = {p["id"]: p for p in bundle["places"]}
        edges = bundle["edges"]
        firm = {nid for nid, n in nodes.items() if n["kind"] in FIRM_KINDS}
        probable = {cid for cid, c in claims.items() if c["tier"] == "probable"}
        unknown = {cid for cid, c in claims.items() if c["status"] == "unknown"}

        def touches_firm_place(place_id: str | None) -> bool:
            return place_id is not None and any(n in firm for n in places[place_id]["node_ids"])

        # E4: one relationship vocabulary; supply relationships join the kinds they name.
        for edge in edges:
            if is_context(edge):
                continue
            rel = edge["relationship"]
            if rel not in SUPPLY_VOCABULARY:
                add(
                    "edges",
                    edge["id"],
                    f"E4 edge {edge['id']} has relationship {rel!r}, outside the vocabulary",
                )
                continue
            source_kinds, target_kinds = SUPPLY_VOCABULARY[rel]
            src_kind, tgt_kind = (
                nodes[edge["source"]]["kind"],
                nodes[edge["target"]]["kind"],
            )
            if src_kind not in source_kinds or tgt_kind not in target_kinds:
                add(
                    "edges",
                    edge["id"],
                    f"E4 edge {edge['id']}: {rel} cannot join {src_kind} to {tgt_kind}",
                )

        # E5: the study chapters keep every listed id, and there are six to eight of them.
        low, high = CHAPTER_COUNT
        if not low <= len(self.chapter_specs) <= high:
            out.append(
                (
                    self.layout.rel(self.layout.chapters),
                    f"E5 there are {len(self.chapter_specs)} study chapters; expected "
                    f"{low} to {high}",
                )
            )
        authored = {c["id"]: c for c in self.chapter_specs}
        for chapter in bundle["chapters"]:
            spec = authored.get(chapter["id"])
            if spec is None:
                continue
            for key in ("node_ids", "claim_ids"):
                lost = [ref for ref in spec[key] if ref not in chapter[key]]
                if lost:
                    add(
                        "chapters",
                        chapter["id"],
                        f"E5 chapter {chapter['id']} lost {key} {lost}",
                    )

        # G1: gap titles are questions; hero parts come first in a gap's node list.
        heroes_set = set(bundle["hero_node_ids"])
        for gap in bundle["gaps"]:
            if len(gap["title"]) > GAP_TITLE_MAX or not gap["title"].endswith("?"):
                add(
                    "gaps",
                    gap["id"],
                    f"G1 gap {gap['id']} title must be a question of at most "
                    f"{GAP_TITLE_MAX} characters",
                )
            if len(gap["description"]) > GAP_DESCRIPTION_MAX:
                add(
                    "gaps",
                    gap["id"],
                    f"G1 gap {gap['id']} description exceeds {GAP_DESCRIPTION_MAX} characters",
                )
            heroes_named = [n for n in gap["node_ids"] if n in heroes_set]
            if heroes_named and gap["node_ids"][0] not in heroes_set:
                add(
                    "gaps",
                    gap["id"],
                    f"G1 gap {gap['id']} lists a non-hero node before its hero parts",
                )

        # P1: prose is plain American English and never describes the research process.
        def prose(coll: str, record_id: str, text: str) -> None:
            stripped = QUOTED.sub(" ", text)
            hit = (
                PROSE_WORDS.search(stripped)
                or BRITISH_SPELLING.search(stripped)
                or PROSE_FIRST_PERSON.search(stripped)
            )
            if hit:
                add(
                    "claims" if coll == "claims" else coll,
                    record_id,
                    f"P1 {coll} {record_id}: {hit.group(0)!r} in {text[:90]!r}",
                )

        for claim in bundle["claims"]:
            prose("claims", claim["id"], claim["statement"])
        for coll, records, fields in (
            ("nodes", bundle["nodes"], ("label",)),
            ("places", bundle["places"], ("label", "coordinate_note")),
            ("processes", bundle["processes"], ("title", "summary")),
            ("gaps", bundle["gaps"], ("title", "description")),
            ("chapters", bundle["chapters"], ("title",)),
        ):
            for record in records:
                for field in fields:
                    if record.get(field):
                        prose(coll, record["id"], record[field])
        prose("bundle", bundle["id"], bundle["product_scope"])

        # R14: industry-only sources force probable.
        for claim in bundle["claims"]:
            kinds = {sources[c["source_id"]]["kind"] for c in claim["citations"]}
            if kinds and kinds <= INDUSTRY_KINDS and claim["tier"] != "probable":
                add(
                    "claims",
                    claim["id"],
                    f"R14 claim {claim['id']} cites only industry sources "
                    f"({', '.join(sorted(kinds))}) and must be probable",
                )

        # R15: a node lists only claims about itself; probable claims stay off firm nodes' routes.
        for node in bundle["nodes"]:
            for cid in node["claim_ids"]:
                if claims[cid]["subject_id"] != node["id"]:
                    add(
                        "nodes",
                        node["id"],
                        f"R15 node {node['id']} lists claim {cid}, whose subject is "
                        f"{claims[cid]['subject_id']}",
                    )
        for step in bundle["processes"]:
            if step["node_id"] in firm or touches_firm_place(step["place_id"]):
                for cid in step["claim_ids"]:
                    if cid in probable:
                        add(
                            "processes",
                            step["id"],
                            f"R15 process {step['id']} carries probable claim {cid} and "
                            f"involves an actor or facility",
                        )
        for place in bundle["places"]:
            if any(n in firm for n in place["node_ids"]):
                for cid in place["claim_ids"]:
                    if cid in probable:
                        add(
                            "places",
                            place["id"],
                            f"R15 place {place['id']} lists an actor or facility and probable "
                            f"claim {cid}",
                        )
        for route in bundle["routes"]:
            if (
                touches_firm_place(route["from_place_id"])
                or touches_firm_place(route["to_place_id"])
                or any(n in firm for n in route["node_ids"])
            ):
                for cid in route["claim_ids"]:
                    if cid in probable:
                        add(
                            "routes",
                            route["id"],
                            f"R15 route {route['id']} involves an actor or facility and "
                            f"probable claim {cid}",
                        )
        for chapter in bundle["chapters"]:
            if any(n in firm for n in chapter["node_ids"]):
                for cid in chapter["claim_ids"]:
                    if cid in probable:
                        add(
                            "chapters",
                            chapter["id"],
                            f"R15 chapter {chapter['id']} names an actor or facility and "
                            f"probable claim {cid}",
                        )

        # R16: unknown claims support no line; inferred claims have no probable premise.
        for line_coll, lines in (("edges", edges), ("routes", bundle["routes"])):
            for line in lines:
                for cid in line["claim_ids"]:
                    if cid in unknown:
                        add(
                            line_coll,
                            line["id"],
                            f"R16 {line['id']} is supported by unknown claim {cid}",
                        )
        for claim in bundle["claims"]:
            if claim["status"] == "inferred":
                for premise in claim["premise_claim_ids"]:
                    if premise in probable:
                        add(
                            "claims",
                            claim["id"],
                            f"R16 inferred claim {claim['id']} has probable premise {premise}",
                        )

        # R17: quotes need four non-space characters, text needs a letter or digit, URLs are clean.
        def url_problem(url: str) -> str | None:
            if re.search(r"\s|[\x00-\x1f\x7f]", url):
                return "contains whitespace or a control character"
            parts = urlsplit(url)
            if parts.username is not None or parts.password is not None or "@" in parts.netloc:
                return "contains userinfo"
            return None

        for claim in bundle["claims"]:
            for field in ("predicate", "value", "statement"):
                if not has_letter_or_digit(claim[field]):
                    add(
                        "claims",
                        claim["id"],
                        f"R17 claim {claim['id']} {field} has no letter or digit",
                    )
            for cit in claim["citations"]:
                if len(re.sub(r"\s", "", cit["quote"])) < 4:
                    add(
                        "claims",
                        claim["id"],
                        f"R17 claim {claim['id']} quote {cit['quote']!r} has fewer than 4 "
                        f"characters",
                    )
        for coll, records, fields in (
            ("nodes", bundle["nodes"], ("label",)),
            ("places", bundle["places"], ("label",)),
            ("processes", bundle["processes"], ("title", "summary")),
            ("gaps", bundle["gaps"], ("title", "description")),
            ("chapters", bundle["chapters"], ("title",)),
            ("sources", bundle["sources"], ("title", "publisher")),
        ):
            for record in records:
                for field in fields:
                    if not has_letter_or_digit(record[field]):
                        add(
                            coll,
                            record["id"],
                            f"R17 {coll} {record['id']} {field} has no letter or digit",
                        )
        for source in bundle["sources"]:
            if source["url"] is not None and url_problem(source["url"]):
                add(
                    "sources",
                    source["id"],
                    f"R17 source {source['id']} url {url_problem(source['url'])}",
                )
        for snap in bundle["snapshots"]:
            if snap["original_url"] is not None and url_problem(snap["original_url"]):
                add(
                    "snapshots",
                    snap["id"],
                    f"R17 snapshot {snap['id']} original_url {url_problem(snap['original_url'])}",
                )

        # R19: no self-edge, no cycle in the edge graph, no claim that conflicts with itself.
        for edge in edges:
            if edge["source"] == edge["target"]:
                add(
                    "edges",
                    edge["id"],
                    f"R19 edge {edge['id']} links {edge['source']} to itself",
                )
        for claim in bundle["claims"]:
            if claim["id"] in claim["conflicts_with"]:
                add(
                    "claims",
                    claim["id"],
                    f"R19 claim {claim['id']} conflicts with itself",
                )
        graph: dict[str, list[tuple[str, str]]] = defaultdict(list)
        for edge in edges:
            graph[edge["source"]].append((edge["target"], edge["id"]))
        state: dict[str, int] = {}
        reported: set[str] = set()

        def visit(node_id: str, path: list[str]) -> None:
            state[node_id] = 1
            for target, edge_id in graph.get(node_id, []):
                if state.get(target) == 1:
                    loop = (
                        path[path.index(target) :] + [target]
                        if target in path
                        else [node_id, target]
                    )
                    if edge_id not in reported:
                        reported.add(edge_id)
                        add(
                            "edges",
                            edge_id,
                            f"R19 edge {edge_id} closes a cycle: {' -> '.join(loop)}",
                        )
                elif state.get(target) is None:
                    visit(target, path + [target])
            state[node_id] = 2

        for node_id in list(nodes):
            if state.get(node_id) is None:
                visit(node_id, [node_id])

        # E1: a plant links only to its company, with operates_site, and that link is dated.
        for edge in edges:
            if is_context(edge):
                continue
            src_kind, tgt_kind = (
                nodes[edge["source"]]["kind"],
                nodes[edge["target"]]["kind"],
            )
            if edge["relationship"] == SITE_RELATIONSHIP or "facility" in (
                src_kind,
                tgt_kind,
            ):
                if (
                    edge["relationship"] != SITE_RELATIONSHIP
                    or src_kind != "facility"
                    or tgt_kind != "actor"
                ):
                    add(
                        "edges",
                        edge["id"],
                        f"E1 edge {edge['id']} ({src_kind} {edge['relationship']} {tgt_kind}): "
                        f"a plant "
                        "links only to its company with operates_site (facility -> actor)",
                    )
                for cid in edge["claim_ids"]:
                    if edge["relationship"] == SITE_RELATIONSHIP and not YEAR_PATTERN.search(
                        claims[cid]["statement"]
                    ):
                        add(
                            "edges",
                            edge["id"],
                            f"E1 operates_site claim {cid} gives no year in its statement",
                        )
        for node in bundle["nodes"]:
            is_new_facility = (
                node["kind"] == "facility" and self.origin_of("nodes", node["id"]) != "base"
            )
            has_site = any(
                e["source"] == node["id"] and e["relationship"] == SITE_RELATIONSHIP for e in edges
            )
            has_context = any(e["source"] == node["id"] and is_context(e) for e in edges)
            if is_new_facility and not (has_site or has_context):
                add(
                    "nodes",
                    node["id"],
                    f"E1 facility {node['id']} has neither an operates_site edge to its company "
                    "nor a context edge",
                )

        # E2: the bundle holds no possible-path records; those are derived in the UI only.
        for edge in edges:
            if "possible" in edge["relationship"]:
                add(
                    "edges",
                    edge["id"],
                    f"E2 edge {edge['id']} is a possible path, which must not be in the bundle",
                )
        for route in bundle["routes"]:
            if route["tier"] not in ("cited", "probable"):
                add(
                    "routes",
                    route["id"],
                    f"E2 route {route['id']} has tier {route['tier']}",
                )

        # E3: a base edge whose id says it is context must carry a context relationship. Context
        # edges are excluded from chains and arcs by upstream() and by the web app.
        for edge in self.base["edges"]:
            if edge["id"].endswith("-context") and not edge["relationship"].endswith(
                CONTEXT_SUFFIXES
            ):
                add(
                    "edges",
                    edge["id"],
                    f"E3 base edge {edge['id']} is context but its relationship "
                    f"{edge['relationship']} does not end in _context",
                )

        # L1: place labels name the place and its country in American English; a country marker
        # carries only the country name. C1: a coordinate note is one plain sentence.
        for place in bundle["places"]:
            name = COUNTRY_NAMES.get(place["country"])
            label = place["label"]
            if name is None:
                ok = False
                name = place["country"]
            elif place["precision"] == "country":
                ok = label == name
            else:
                ok = label == name or label.endswith(f", {name}")
            if not ok:
                add(
                    "places",
                    place["id"],
                    f"L1 place {place['id']} label {label!r} must read 'City, {name}' or "
                    f"'{name}' (the country's name from iso3166.json); fix the label or the "
                    "country",
                )
            note = place.get("coordinate_note")
            if note is not None and not is_one_sentence(note.strip()):
                add(
                    "places",
                    place["id"],
                    f"C1 place {place['id']} coordinate note is not one sentence",
                )

        # H1: an inferred or unknown claim says so in its statement's first words.
        for claim in bundle["claims"]:
            prefix = HONESTY_PREFIX.get(claim["status"])
            if prefix is not None and not claim["statement"].startswith(prefix):
                add(
                    "claims",
                    claim["id"],
                    f"H1 {claim['status']} claim {claim['id']} must start with {prefix!r}",
                )

        # K1: each conflict pair is two parallel claims: the same predicate and a short bare value.
        for claim in bundle["claims"]:
            for other_id in claim["conflicts_with"]:
                other = claims[other_id]
                if other["subject_id"] != claim["subject_id"]:
                    add(
                        "claims",
                        claim["id"],
                        f"K1 conflict {claim['id']} / {other_id}: subjects differ "
                        f"({claim['subject_id']} vs {other['subject_id']})",
                    )
                if other["predicate"] != claim["predicate"]:
                    add(
                        "claims",
                        claim["id"],
                        f"K1 conflict {claim['id']} / {other_id}: predicates differ "
                        f"({claim['predicate']} vs {other['predicate']})",
                    )
                for side in (claim, other):
                    if len(side["value"]) > CONFLICT_VALUE_MAX:
                        add(
                            "claims",
                            side["id"],
                            f"K1 conflicting claim {side['id']} value is longer than "
                            f"{CONFLICT_VALUE_MAX} characters",
                        )

        # I2: an unknown or inferred claim supports no line (edge or route).
        for claim in bundle["claims"]:
            if claim["status"] in ("unknown", "inferred"):
                for line_coll, lines in (
                    ("edges", edges),
                    ("routes", bundle["routes"]),
                ):
                    for line in lines:
                        if claim["id"] in line["claim_ids"]:
                            add(
                                line_coll,
                                line["id"],
                                f"I2 {line['id']} is drawn on {claim['status']} claim "
                                f"{claim['id']}",
                            )

        # Orphans: every new node reaches a hero part through a supply edge, or through a context
        # edge (E3). Context connects a node to the story, such as a fibre brand's plants, but it is
        # never walked as a chain (upstream() and the app skip it).
        heroes = list(bundle["hero_node_ids"])
        products = [n["id"] for n in bundle["nodes"] if n["kind"] == "product"]
        reach = set(heroes) | set(products)
        grew = True
        while grew:
            grew = False
            for edge in edges:
                ends = {edge["source"], edge["target"]}
                if ends & reach and not ends <= reach:
                    reach |= ends
                    grew = True
        for node in bundle["nodes"]:
            if node["id"] not in reach:
                add(
                    "nodes",
                    node["id"],
                    f"orphan: node {node['id']} is not connected to a hero part or the product "
                    "through any edge. A component joins the product with a part_of edge supported "
                    "by the listing claim that names it (research/README.md)",
                )

        # E6: a supply line may not rest only on captures that could not be re-read. Context lines
        # may, because they are labelled as context and never drawn as supply.
        capture = {s["id"]: s["capture_method"] for s in bundle["snapshots"]}

        def only_unverified(claim_id: str) -> bool:
            cites = claims[claim_id]["citations"]
            return bool(cites) and all(
                capture[c["snapshot_id"]].endswith("_unverified") for c in cites
            )

        for edge in edges:
            if (
                not is_context(edge)
                and edge["claim_ids"]
                and all(only_unverified(c) for c in edge["claim_ids"])
            ):
                add(
                    "edges",
                    edge["id"],
                    f"E6 edge {edge['id']} is a supply link that rests only on unverified "
                    "captures; it must carry a _context relationship",
                )
        for route in bundle["routes"]:
            if route["claim_ids"] and all(only_unverified(c) for c in route["claim_ids"]):
                add(
                    "routes",
                    route["id"],
                    f"E6 route {route['id']} rests only on unverified captures",
                )
        return out

    def enforce_item(self, bundle: dict[str, Any]) -> list[tuple[str, str]]:
        """N1 to N7 and the prose rule P1 for the catalog fields, the lead claims and the journey.

        Every finding is about meta.json, so each one carries that file as its origin.
        """
        origin = self.layout.rel(self.layout.meta)
        out: list[tuple[str, str]] = []
        summary, category = bundle["summary"], bundle["category"]
        if not SUMMARY_MIN <= len(summary) <= SUMMARY_MAX:
            out.append(
                (
                    origin,
                    f"N2 summary is {len(summary)} characters; it must be {SUMMARY_MIN} to "
                    f"{SUMMARY_MAX}",
                )
            )
        elif not has_letter_or_digit(summary):
            out.append((origin, "N2 summary has no letter or digit"))
        elif not is_one_sentence(summary):
            out.append((origin, "N2 summary must be exactly one sentence"))
        if not 1 <= len(category) <= CATEGORY_MAX:
            out.append(
                (
                    origin,
                    f"N3 category is {len(category)} characters; it must be 1 to {CATEGORY_MAX}",
                )
            )
        revised = datetime.fromisoformat(bundle["revised_at"])
        researched = datetime.fromisoformat(bundle["researched_at"])
        if revised < researched:
            out.append((origin, "N4 revised_at is earlier than researched_at"))

        titles = {"summary": summary, "category": category}
        for key, title in bundle.get("journey", {}).items():
            titles[f"journey.{key}"] = title
            if not 1 <= len(title) <= JOURNEY_TITLE_MAX:
                out.append(
                    (
                        origin,
                        f"N7 journey.{key} is {len(title)} characters; it must be 1 to "
                        f"{JOURNEY_TITLE_MAX}",
                    )
                )
        for field, text in titles.items():
            stripped = QUOTED.sub(" ", text)
            hit = (
                PROSE_WORDS.search(stripped)
                or BRITISH_SPELLING.search(stripped)
                or PROSE_FIRST_PERSON.search(stripped)
            )
            if hit:
                out.append((origin, f"P1 {field}: {hit.group(0)!r} in {text[:90]!r}"))

        claims = {c["id"]: c for c in bundle["claims"]}
        nodes = {n["id"]: n for n in bundle["nodes"]}
        for node in bundle["nodes"]:
            if "lead_claim_ids" not in node:
                continue
            refs = node["lead_claim_ids"]
            if len(refs) > LEAD_CLAIMS_MAX:
                out.append(
                    (
                        origin,
                        f"N5 node {node['id']} has {len(refs)} lead claims; at most 3",
                    )
                )
            if len(set(refs)) != len(refs):
                out.append((origin, f"N5 node {node['id']} repeats a lead claim"))
            reach = set(upstream(node["id"], bundle["edges"])) | {node["id"]}
            for cid in refs:
                claim = claims.get(cid)
                if claim is None:
                    out.append((origin, f"N5 node {node['id']} leads with unknown claim {cid}"))
                    continue
                if claim["subject_id"] not in reach:
                    out.append(
                        (
                            origin,
                            f"N5 lead claim {cid} is about {claim['subject_id']}, outside "
                            f"{node['id']} and its supply chain",
                        )
                    )
                elif claim["subject_id"] != node["id"] and cid not in attached_to_chain(
                    bundle, reach | {node["id"]}
                ):
                    out.append(
                        (
                            origin,
                            f"N5 lead claim {cid} on {node['id']} is named by no supply edge, "
                            "process or chapter of its chain; context edges do not count",
                        )
                    )
                if claim["status"] == "unknown":
                    out.append((origin, f"N5 lead claim {cid} has status unknown"))
        for hero in bundle["hero_node_ids"]:
            if not nodes[hero].get("lead_claim_ids"):
                out.append((origin, f"N6 hero node {hero} has no lead claim"))
        out.extend(self.enforce_summary_sites(bundle))
        return out

    def enforce_summary_sites(self, bundle: dict[str, Any]) -> list[tuple[str, str]]:
        origin = self.layout.rel(self.layout.meta)
        return [
            (origin, message)
            for message in summary_site_problems(
                bundle, self.meta.get("summary_facts"), bundle["summary"]
            )
        ]

    def enforce_schema22(self, bundle: dict[str, Any]) -> list[tuple[str, str]]:
        """Schema 2.2 (REG) and the displayed text rule (D1): what the gate checks on every bundle.

        An actor and a place name a registry record, or are marked local with a reason. A displayed
        text is plain: no control or format character, no markup, no edge space, within its limit.
        """
        out: list[tuple[str, str]] = []
        for node in bundle["nodes"]:
            if (
                node["kind"] == "actor"
                and "registry_id" not in node
                and node.get("registry") != REGISTRY_LOCAL
            ):
                out.append(
                    (
                        self.origin_of("nodes", node["id"]),
                        f"REG actor {node['id']} needs a registry_id, or registry 'local'",
                    )
                )
            if node.get("registry") == REGISTRY_LOCAL and not node.get("registry_reason"):
                out.append(
                    (
                        self.origin_of("nodes", node["id"]),
                        f"REG {node['id']} is local without a reason",
                    )
                )
            for key, pattern in (
                ("registry_id", MAKER_ID),
                ("place_registry_id", PLACE_ID),
            ):
                if key in node and not (
                    isinstance(node[key], str) and pattern.fullmatch(node[key])
                ):
                    out.append(
                        (
                            self.origin_of("nodes", node["id"]),
                            f"REG {node['id']} {key} is not a slug",
                        )
                    )
        for place in bundle["places"]:
            if "registry_id" not in place and place.get("registry") != REGISTRY_LOCAL:
                out.append(
                    (
                        self.origin_of("places", place["id"]),
                        f"REG place {place['id']} needs a registry_id, or registry 'local'",
                    )
                )
            if place.get("registry") == REGISTRY_LOCAL and not place.get("registry_reason"):
                out.append(
                    (
                        self.origin_of("places", place["id"]),
                        f"REG {place['id']} is local without a reason",
                    )
                )
            if "registry_id" in place and not (
                isinstance(place["registry_id"], str) and PLACE_ID.fullmatch(place["registry_id"])
            ):
                out.append(
                    (
                        self.origin_of("places", place["id"]),
                        f"REG {place['id']} registry_id is not a slug",
                    )
                )
        records = (
            [("nodes", n) for n in bundle["nodes"]]
            + [("places", p) for p in bundle["places"]]
            + [("claims", c) for c in bundle["claims"]]
            + [("sources", s) for s in bundle["sources"]]
            + [("processes", s) for s in bundle["processes"]]
            + [("chapters", c) for c in bundle["chapters"]]
            + [("gaps", g) for g in bundle["gaps"]]
        )
        for coll, record in records:
            for field, limit in DISPLAYED_FIELDS.get(coll, {}).items():
                if isinstance(record.get(field), str):
                    problem = display_problem(record[field], limit)
                    if problem:
                        out.append(
                            (
                                self.origin_of(coll, record["id"]),
                                f"D1 {coll} {record['id']} {field} {problem}",
                            )
                        )
        return out

    def assemble(self) -> tuple[dict[str, Any], list[tuple[str, str]]]:
        self.apply_base_patches()
        self.load_findings()
        self.apply_registry()
        self.verify_base_patches()
        self.dedupe_sources()
        self.verify_snapshots()
        self.verify_claims()
        self.cascade_claims()
        self.normalise_claims()
        self.mirror_conflicts()
        self.attach_claims()
        self.build_chapters()
        self.prune()
        self.normalise_edges()
        self.normalise_routes()
        self.normalise_places()
        self.check_processes()
        illustration = self.apply_illustration()
        self.prune()
        self.check_references()
        self.check_verification()
        self.apply_meta_leads()

        for node in self.items["nodes"]:
            node["claim_ids"] = list(dict.fromkeys(node["claim_ids"]))

        bundle: dict[str, Any] = {}
        for key, value in self.base.items():
            if key in COLLECTIONS or key in (
                "illustration",
                "researched_at",
                "product_scope",
                "schema_version",
            ):
                continue
            bundle[key] = value
        bundle["schema_version"] = OUTPUT_SCHEMA
        bundle["number"] = self.meta["number"]
        bundle["category"] = self.meta["category"]
        bundle["summary"] = self.meta["summary"]
        bundle["researched_at"] = self.latest_snapshot_time()
        bundle["revised_at"] = self.meta.get("revised_at", bundle["researched_at"])
        bundle["product_scope"] = self.base["product_scope"]
        if "journey" in self.meta:
            bundle["journey"] = {key: self.meta["journey"][key] for key in JOURNEY_KEYS}
        bundle["illustration"] = illustration
        for coll in COLLECTIONS:
            bundle[coll] = [self.ordered(coll, r) for r in self.items[coll]]
        ordered_bundle = {key: bundle[key] for key in self.ordered_top_keys(bundle)}
        self.verify_final(ordered_bundle)
        violations = (
            self.enforce(ordered_bundle)
            + self.enforce_item(ordered_bundle)
            + self.enforce_schema22(ordered_bundle)
        )
        return ordered_bundle, violations

    def ordered_top_keys(self, bundle: dict[str, Any]) -> list[str]:
        return [k for k in TOP_ORDER if k in bundle] + [k for k in bundle if k not in TOP_ORDER]

    def ordered(self, coll: str, record: dict[str, Any]) -> dict[str, Any]:
        fields, _ = FIELDS[coll]
        if coll == "nodes":
            fields = NODE_ORDER
        out = {f: record[f] for f in fields if f in record}
        if coll == "claims":
            out["citations"] = [{f: cit[f] for f in CITATION_FIELDS} for cit in record["citations"]]
        return out

    def report(self, bundle: dict[str, Any]) -> None:
        for kind in sorted(self.ledger.events):
            events = self.ledger.events[kind]
            print(f"{kind} ({len(events)})")
            for event in events:
                print(f"  {event}")
        print("SUMMARY")
        for coll in COLLECTIONS:
            print(f"  {coll}: {len(bundle[coll])}")
        print_summary(bundle)


# D1: the limits of each displayed field, by record kind (the gate's rules_v5.py holds the same).
DISPLAYED_FIELDS: dict[str, dict[str, int | None]] = {
    "nodes": {"label": 80, "category": 80, "registry_reason": 400},
    "places": {"label": 80, "coordinate_note": 400, "registry_reason": 400},
    "claims": {"predicate": 80, "value": 160, "statement": 400},
    "sources": {"title": 160, "publisher": 120},
    "processes": {"title": 120, "summary": 400},
    "chapters": {"title": 120},
    "gaps": {"title": 80, "description": 400},
}


def attached_to_chain(bundle: dict[str, Any], chain: set[str]) -> set[str]:
    """Claims named by a supply edge that touches the chain, a process of it, or a chapter of it."""
    named: set[str] = set()
    for edge in bundle["edges"]:
        if not is_context(edge) and (edge["source"] in chain or edge["target"] in chain):
            named.update(edge["claim_ids"])
    for step in bundle["processes"]:
        if step["node_id"] in chain:
            named.update(step["claim_ids"])
    for chapter in bundle["chapters"]:
        if chain & set(chapter["node_ids"]):
            named.update(chapter["claim_ids"])
    return named


def print_summary(bundle: dict[str, Any]) -> None:
    nodes = {n["id"]: n for n in bundle["nodes"]}
    claims = {c["id"]: c for c in bundle["claims"]}
    places = bundle["places"]

    def tally(items: list[Any]) -> dict[str, int]:
        counts: dict[str, int] = {}
        for item in items:
            counts[item] = counts.get(item, 0) + 1
        return dict(sorted(counts.items()))

    print("NODES by kind:", tally([n["kind"] for n in bundle["nodes"]]))
    print("CLAIMS by tier:", tally([c["tier"] for c in bundle["claims"]]))
    print("CLAIMS by status:", tally([c["status"] for c in bundle["claims"]]))
    edge_tiers = []
    for edge in bundle["edges"]:
        probable = any(claims[c]["tier"] == "probable" for c in edge["claim_ids"])
        edge_tiers.append("probable" if probable else "cited")
    print("EDGES by derived tier (D2):", tally(edge_tiers))
    print("PLACES by precision:", tally([p["precision"] for p in places]))
    print("PLACES by country:", tally([p["country"] for p in places]))
    print("ROUTES by tier:", tally([r["tier"] for r in bundle["routes"]]))
    print("ROUTES by mode:", tally([r["mode"] for r in bundle["routes"]]))
    per_node = tally([s["node_id"] for s in bundle["processes"]])
    print("PROCESSES per node:", per_node)
    print("GAPS:", len(bundle["gaps"]))
    long_claims = [c["id"] for c in bundle["claims"] if len(c["statement"]) > 200]
    print("CLAIMS over 200 characters:", len(long_claims), long_claims)
    print("RELATIONSHIPS:", tally([e["relationship"] for e in bundle["edges"]]))
    uncited = [
        s["id"]
        for s in bundle["snapshots"]
        if not any(
            cit["snapshot_id"] == s["id"] for c in bundle["claims"] for cit in c["citations"]
        )
    ]
    print("SNAPSHOTS not cited by any claim:", len(uncited))
    print("CHAPTERS:", [c["id"] for c in bundle["chapters"]])
    print("HERO PARTS")
    for hero in bundle["hero_node_ids"]:
        print_hero(hero, bundle, nodes)


def is_context(edge: dict[str, Any]) -> bool:
    return bool(edge["relationship"].endswith(CONTEXT_SUFFIXES))


def site_number(token: str) -> int:
    """The value of a digit or number-word token of SITE_MENTION: "7", "five" or "twenty-one"."""
    if token.isdigit():
        return int(token)
    return sum(SITE_COUNT_WORDS[word] for word in re.split(r"[- ]", token.lower()))


def site_mentions(summary: str) -> list[int]:
    """Each count of sites the summary states, in order."""
    return [site_number(match.group(1)) for match in SITE_MENTION.finditer(summary)]


def candidate_sites_of(bundle: dict[str, Any], part_id: str) -> set[str]:
    """The candidate sites (E1) of one part, counted as the web app counts them (supplyChainFor).

    The upstream nodes are walked through supply edges only (E3), never through a finished product.
    A facility is a candidate site when an `operates_site` edge joins it to a maker of the part,
    unless a supply edge names it as a supplier in its own right, or it is the part, a maker or a
    material.
    """
    nodes = {node["id"]: node for node in bundle["nodes"]}
    edges = [
        edge
        for edge in bundle["edges"]
        if not is_context(edge) and edge["source"] != edge["target"]
    ]
    visited = {part_id}
    found: list[str] = []
    queue = [part_id]
    for current in queue:
        if current != part_id and nodes.get(current, {}).get("chain_tier") == 0:
            continue
        for edge in edges:
            if edge["target"] != current or edge["source"] in visited:
                continue
            visited.add(edge["source"])
            queue.append(edge["source"])
            found.append(edge["source"])
    upstream_nodes = [nodes[node_id] for node_id in found if node_id in nodes]

    def sites_of(maker_ids: set[str]) -> set[str]:
        sites: set[str] = set()
        for edge in bundle["edges"]:
            if edge["relationship"] != SITE_RELATIONSHIP:
                continue
            if edge["source"] in maker_ids:
                pair = edge["target"]
            elif edge["target"] in maker_ids:
                pair = edge["source"]
            else:
                continue
            if pair in nodes and nodes[pair]["kind"] == "facility":
                sites.add(pair)
        return sites

    actor_ids = {node["id"] for node in upstream_nodes if node["kind"] == "actor"}
    direct = {edge["source"] for edge in edges if edge["relationship"] != SITE_RELATIONSHIP}
    site_ids = sites_of(actor_ids) - direct
    makers = [
        node
        for node in upstream_nodes
        if (node["kind"] == "actor" or node.get("chain_tier") == 2) and node["id"] not in site_ids
    ]
    materials = [
        node
        for node in upstream_nodes
        if node.get("chain_tier") == 3 and node["kind"] != "actor" and node["id"] not in site_ids
    ]
    exclude = {part_id} | {node["id"] for node in makers} | {node["id"] for node in materials}
    maker_actor_ids = {node["id"] for node in makers if node["kind"] == "actor"}
    return {site for site in sites_of(maker_actor_ids) if site not in exclude}


def summary_site_problems(
    bundle: dict[str, Any], facts: dict[str, Any] | None, summary: str
) -> list[str]:
    """N8: a count of candidate sites in the summary is the count the bundle gives one traced part.

    summary_facts names the part and its count. The merge counts the part's candidate sites in the
    bundle it builds, as the web app does, so a summary cannot state a number the page lacks.
    """
    mentions = site_mentions(summary)
    if facts is None:
        if mentions:
            return [
                "N8 summary states a count of sites, but meta.json names no part for it in "
                "summary_facts.candidate_sites"
            ]
        return []
    part = facts["candidate_sites"]["part"]
    count = facts["candidate_sites"]["count"]
    if part not in bundle["hero_node_ids"]:
        return [f"N8 summary_facts names {part}, which is not a traced part"]
    problems: list[str] = []
    actual = len(candidate_sites_of(bundle, part))
    if actual != count:
        problems.append(
            f"N8 summary_facts gives {count} candidate sites for {part}; the bundle has {actual}"
        )
    if not mentions:
        problems.append("N8 summary_facts gives a count of sites the summary does not state")
    for value in mentions:
        if value != count:
            problems.append(
                f"N8 summary states {value} sites; summary_facts counts {count} for {part}"
            )
    return problems


def upstream(node_id: str, edges: list[dict[str, Any]]) -> list[str]:
    """Nodes upstream of node_id, nearest first, each once, as the web app walks them.

    An edge reads as "source supplies target". Context edges (E3) are never walked.
    """
    order: list[str] = []
    visited = {node_id}
    queue = [node_id]
    for current in queue:
        for edge in edges:
            if is_context(edge) or edge["target"] != current or edge["source"] in visited:
                continue
            visited.add(edge["source"])
            queue.append(edge["source"])
            order.append(edge["source"])
    return order


def print_hero(hero: str, bundle: dict[str, Any], nodes: dict[str, dict[str, Any]]) -> None:
    edges = bundle["edges"]
    placed_by: dict[str, list[str]] = {}
    for place in bundle["places"]:
        for node_id in place["node_ids"]:
            placed_by.setdefault(node_id, []).append(place["id"])
    chain = upstream(hero, edges)
    print(f"  {hero} ({nodes[hero]['label']})")
    for label, wanted in (("tier 2", 2), ("tier 3", 3)):
        rows = [n for n in chain if nodes[n]["chain_tier"] == wanted]
        located = [n for n in rows if n in placed_by]
        print(f"    {label}: {len(rows)} linked, {len(located)} with a map place")
        for n in rows:
            where = ", ".join(placed_by.get(n, [])) or "NO MAP PLACE"
            print(f"      {n} [{nodes[n]['kind']}] -> {where}")
    for actor in (n for n in chain if nodes[n]["kind"] == "actor"):
        sites = [
            e["source"]
            for e in edges
            if e["target"] == actor and e["relationship"] == SITE_RELATIONSHIP
        ]
        print(
            f"    actor upstream: {actor}; sites it operates (which made this part not "
            f"established): {', '.join(sites) or 'none'}"
        )
    context = sorted(
        {
            e["source"] + " -> " + e["target"] + " (" + e["relationship"] + ")"
            for e in edges
            if is_context(e) and e["target"] in set(chain) | {hero}
        }
    )
    print("    context links excluded (E3):", "; ".join(context) or "none")
    routes = [r["id"] for r in bundle["routes"] if hero in r["node_ids"]]
    print("    routes for this hero:", ", ".join(routes) or "none")


def json_text(bundle: dict[str, Any]) -> str:
    return json.dumps(bundle, ensure_ascii=False, indent=2) + "\n"


def index_entry(bundle: dict[str, Any]) -> dict[str, Any]:
    """One index row: id, title and subtitle, then each INDEX_FIELDS field the bundle holds."""
    entry: dict[str, Any] = {
        "id": bundle["id"],
        "title": bundle["title"],
        "subtitle": bundle["subtitle"],
    }
    for field in INDEX_FIELDS:
        if field in bundle:
            entry[field] = bundle[field]
    return entry


def index_text(root: Path, built: dict[str, dict[str, Any]]) -> str:
    """index.json lists every bundle on disk. Bundles built in this run replace the disk copies."""
    entries: dict[str, dict[str, Any]] = {}
    for path in sorted((root / "data" / "products").glob("*/bundle.json")):
        if path.parent.name in built:
            continue
        doc = load_json(path)
        entries[doc["id"]] = index_entry(doc)
    for bundle in built.values():
        entries[bundle["id"]] = index_entry(bundle)
    ordered = [entries[key] for key in sorted(entries)]
    return json.dumps(ordered, ensure_ascii=False, indent=2) + "\n"


def write_if_changed(path: Path, text: str) -> bool:
    if path.exists() and path.read_text(encoding="utf-8") == text:
        return False
    path.write_text(text, encoding="utf-8", newline="\n")
    return True


def _record_summary(name: str, old: list[Any], new: list[Any]) -> str | None:
    """One line per list: records only in the build, only in the committed file, or changed."""
    if old == new:
        return None
    if not all(isinstance(r, dict) and "id" in r for r in old + new):
        return f"{name}: differs"
    old_map = {r["id"]: r for r in old}
    new_map = {r["id"]: r for r in new}
    groups = (
        ("only in the build", sorted(set(new_map) - set(old_map))),
        ("only in the committed file", sorted(set(old_map) - set(new_map))),
        (
            "changed",
            sorted(k for k in set(old_map) & set(new_map) if old_map[k] != new_map[k]),
        ),
    )
    parts = []
    for label, ids in groups:
        if ids:
            shown = ", ".join(ids[:6]) + (" ..." if len(ids) > 6 else "")
            parts.append(f"{len(ids)} {label} ({shown})")
    return f"{name}: " + ("; ".join(parts) if parts else "same records in another order")


def describe_difference(label: str, path: Path, built: str) -> list[str]:
    """Why a committed file differs from the build: a summary per collection, then a short diff."""
    if not path.is_file():
        return [f"{label} is missing"]
    committed = path.read_text(encoding="utf-8")
    if committed == built:
        return []
    lines = [f"{label} differs from the merge output"]
    old, new = json.loads(committed), json.loads(built)
    if isinstance(old, dict) and isinstance(new, dict):
        for key in sorted(set(old) | set(new)):
            if (
                key in old
                and key in new
                and isinstance(old[key], list)
                and isinstance(new[key], list)
            ):
                line = _record_summary(key, old[key], new[key])
            else:
                line = None if old.get(key) == new.get(key) else f"{key}: differs"
            if line is not None:
                lines.append("  " + line)
    elif isinstance(old, list) and isinstance(new, list):
        line = _record_summary(label, old, new)
        lines.append("  " + (line or "order differs"))
    diff = list(difflib.unified_diff(committed.splitlines(), built.splitlines(), n=0, lineterm=""))
    lines.extend("  " + row for row in diff[:40])
    if len(diff) > 40:
        lines.append(f"  ... {len(diff) - 40} more diff lines")
    return lines


def parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--product",
        help="merge only this product id (default: every folder under research/ with a base.json)",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="build in memory; exit 1 with a summary if a committed bundle or index differs",
    )
    parser.add_argument(
        "--require-raw",
        action="store_true",
        help="exit 1 when a product has no research/<id>/raw folder",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None, root: Path = REPO) -> int:
    args = parse_args(argv)
    built: dict[str, tuple[Layout, dict[str, Any]]] = {}
    failures = 0
    for product in product_ids(root, args.product):
        layout = Layout(root, product)
        if layout.raw.is_dir():
            print(f"{product}: raw verification on ({layout.rel(layout.raw)})")
        elif args.require_raw:
            fail(f"{layout.rel(layout.raw)} is absent and --require-raw was given")
        else:
            print(
                f"{product}: raw verification SKIPPED, {layout.rel(layout.raw)} is absent; "
                "sha256, quote and url checks still ran"
            )
        merge = Merge(layout)
        bundle, violations = merge.assemble()
        merge.report(bundle)
        if violations:
            print(f"INTEGRITY FAILURES for {product} ({len(violations)}); nothing written")
            for origin, message in violations:
                print(f"  [{origin}] {message}")
            failures += len(violations)
        built[product] = (layout, bundle)
    if failures:
        sys.exit(f"merge_findings: {failures} integrity failure(s); see above")

    texts = {product: json_text(bundle) for product, (_, bundle) in built.items()}
    index = index_text(root, {product: bundle for product, (_, bundle) in built.items()})
    index_path = root / "data" / "products" / "index.json"
    if args.check:
        problems: list[str] = []
        for product, (layout, _) in built.items():
            problems += describe_difference(
                layout.rel(layout.bundle), layout.bundle, texts[product]
            )
        problems += describe_difference(index_path.relative_to(root).as_posix(), index_path, index)
        if problems:
            print("\n".join(problems))
            print("CHECK FAILED: regenerate with python3 scripts/merge_findings.py and commit")
            return 1
        print(f"CHECK ok: {len(built)} bundle(s) and index.json match the merge output")
        return 0

    for product, (layout, _) in built.items():
        changed = write_if_changed(layout.bundle, texts[product])
        print(f"WROTE {layout.rel(layout.bundle)}: {'changed' if changed else 'unchanged'}")
    changed = write_if_changed(index_path, index)
    print(
        f"WROTE {index_path.relative_to(root).as_posix()}: {'changed' if changed else 'unchanged'}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
