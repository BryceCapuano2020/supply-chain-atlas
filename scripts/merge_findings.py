#!/usr/bin/env python3
"""Merge research findings into the canonical X-LAB RS7 bundle (schema 2.0).

The output is a pure function of the pristine base (research/xlab-rs7/legacy/base-v2.json),
the findings files and illustration.json, so re-running reproduces the same bytes. Snapshots
and claims that fail verification are dropped with everything that depends on them. Colliding
or unresolvable ids stop the run. Every drop, flip, removal and normalisation is printed,
followed by a summary of the merged bundle.

Usage (from the repo root): python3 scripts/merge_findings.py
"""

from __future__ import annotations

import copy
import hashlib
import json
import re
import sys
from datetime import datetime
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[1]
PRODUCT_ID = "xlab-rs7"
BASE_PATH = REPO / "research/xlab-rs7/legacy/base-v2.json"
FINDINGS_DIR = REPO / "research/xlab-rs7/findings"
FINDINGS_NAMES = ("frame", "groupset", "wheelset", "tires")
ILLUSTRATION_PATH = FINDINGS_DIR / "illustration.json"
RAW_DIR = REPO / "research/xlab-rs7/raw"
PRODUCT_DIR = REPO / "data/products"
BUNDLE_PATH = PRODUCT_DIR / PRODUCT_ID / "bundle.json"
SVG_PATH = PRODUCT_DIR / PRODUCT_ID / "illustration.svg"
INDEX_PATH = PRODUCT_DIR / "index.json"

ID_PATTERN = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,127}")
COUNTRY_PATTERN = re.compile(r"[A-Z]{2}")
FIRM_KINDS = frozenset({"actor", "facility"})
MANUFACTURER_KINDS = frozenset({"manufacturer", "manufacturer_catalog"})
MANUFACTURER_OR_OWNER_KINDS = MANUFACTURER_KINDS | {"owner_anecdote", "owner_statement"}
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
        ("id", "label", "kind", "category", "chain_tier", "claim_ids", "hotspot"),
        frozenset({"hotspot"}),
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
        frozenset(),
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
        ),
        frozenset({"coordinate_note"}),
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

PROBABLE_SCOPE_SENTENCE = (
    "Probable statements are industry-level: they describe what is typical for a material or "
    "process in this industry and are not confirmed for this bike."
)

# New chapters for the findings. Titles state only what the listed claims show.
NEW_CHAPTERS: tuple[dict[str, Any], ...] = (
    {
        "id": "frame-fibre",
        "title": "Frame fibre: industry steps, no plant traced to this frame",
        "node_ids": [
            "frame",
            "frm-carbon-fibre",
            "frm-pan-precursor",
            "frm-acrylonitrile",
            "frm-prepreg",
            "frm-toray-ehime",
            "frm-toray-decatur",
            "frm-toray-spartanburg",
            "frm-xds-guangming",
        ],
        "claim_ids": [
            "frm-term-precursor",
            "frm-term-oxidation",
            "frm-term-carbonization",
            "frm-surface-sizing",
            "frm-term-prepreg",
            "frm-cma-grades",
            "frm-ehime-capacity",
            "frm-cma-decatur",
            "frm-cma-spartanburg",
            "frm-sznews-guangming",
            "frm-xds-process-merged",
            "frm-cf-china",
            "frm-acn-ammox",
            "frm-acn-asia",
            "frm-nal-spin",
            "frm-route-container",
        ],
    },
    {
        "id": "derailleur-plant",
        "title": "Which Shimano plant made the derailleur?",
        "node_ids": [
            "rear_derailleur",
            "shimano",
            "grp-fac-sakai",
            "grp-fac-shimonoseki",
            "grp-fac-singapore",
            "grp-fac-johor",
            "grp-fac-kunshan",
            "grp-fac-tianjin",
            "grp-fac-batangas",
            "grp-mat-aluminium",
            "grp-mat-steel",
            "grp-mat-alumina",
            "grp-mat-bauxite",
        ],
        "claim_ids": [
            "grp-c-filing-mfg",
            "grp-c-filing-japan-sites",
            "grp-c-filing-overseas-sites",
            "grp-c-filing-105-orders",
            "grp-c-bm-sakai-products",
            "grp-c-bm-sakai-process",
            "grp-c-bm-shimonoseki-forging",
            "grp-c-bm-singapore-forging",
            "grp-c-rd-manufacturer",
            "grp-c-rd-material-list",
            "grp-c-rd-cold-forged-copy",
            "grp-c-georgeron-1963",
            "grp-p-overseas-components",
            "grp-p-aluminium-china-share",
            "grp-p-steel-china-share",
            "grp-p-alumina-to-smelters",
            "grp-p-bauxite-guinea-share",
            "grp-p-bauxite-alumina-ratio",
        ],
    },
    {
        "id": "rubber",
        "title": "Rubber with no named factory",
        "node_ids": [
            "tires",
            "tyr-natural-rubber",
            "tyr-synthetic-rubber",
            "tyr-butadiene",
            "tyr-carbon-black",
            "tyr-nylon-cord",
            "tyr-aramid-fibre",
            "branta",
        ],
        "claim_ids": [
            "tyr-claim-branta-no-tyres",
            "tyr-claim-tyre-composition",
            "tyr-claim-nr-plantation",
            "tyr-claim-nr-th-id",
            "tyr-claim-nr-ci",
            "tyr-claim-nr-consumption",
            "tyr-claim-sbr",
            "tyr-claim-butadiene-origin",
            "tyr-claim-butadiene-use",
            "tyr-claim-carbon-black",
            "tyr-claim-nylon-cord",
            "tyr-claim-aramid-bead",
            "tyr-claim-step-mixing",
            "tyr-claim-step-cord",
            "tyr-claim-step-bead",
            "tyr-claim-step-building",
            "tyr-claim-step-curing",
            "tyr-claim-step-inspection",
        ],
    },
    {
        "id": "wheel-build",
        "title": "Wheelset: C45 and C50 listings disagree, no rim plant named",
        "node_ids": [
            "wheelset",
            "whl-carbon-rim",
            "whl-stainless-spoke-wire",
            "whl-hepu",
            "branta",
            "xds",
        ],
        "claim_ids": [
            "sb-wheelset",
            "catalog-wheel",
            "whl-c-xlab-us-wheelset",
            "whl-c-branta-roof",
            "whl-c-xds-volume",
            "whl-c-xds-factories",
            "whl-c-warranty-carbon-rim",
            "whl-c-ulr-rim-fibre",
            "whl-c-c50ul-rim-fibre",
            "whl-c-c50ul-bearing",
            "whl-c-stainless-china-share",
            "whl-c-step-layup",
            "whl-c-step-cure",
            "whl-c-step-spoke-hole",
            "whl-c-step-finish",
            "whl-c-step-lacing",
            "whl-c-step-truing",
        ],
    },
)


def fail(message: str) -> None:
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
        fail(f"cannot read {path.relative_to(REPO)}: {exc}")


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
    def __init__(self) -> None:
        self.ledger = Ledger()
        self.base = load_json(BASE_PATH)
        if (
            self.base.get("schema_version") != "2.0"
            or self.base.get("id") != PRODUCT_ID
        ):
            fail("base is not the schema 2.0 xlab-rs7 bundle")
        self.items: dict[str, list[dict[str, Any]]] = {
            c: copy.deepcopy(self.base.get(c, [])) for c in COLLECTIONS
        }
        self.base_ids: dict[str, set[str]] = {
            c: {r["id"] for r in self.items[c]} for c in COLLECTIONS
        }
        self.new_ids: dict[str, set[str]] = {c: set() for c in COLLECTIONS}
        self.raw_paths: dict[str, str] = {}
        self.snapshot_sources: set[str] = set()
        self.dropped_snapshots: dict[str, str] = {}
        self.dropped_claims: dict[str, str] = {}
        self.illustration: dict[str, Any] = {}

    # ---- lookups -------------------------------------------------------------------------

    def table(self, coll: str) -> dict[str, dict[str, Any]]:
        return {r["id"]: r for r in self.items[coll]}

    def known_ids(self, coll: str) -> set[str]:
        """Ids that exist in the base or were supplied by a findings file, before any drop."""
        return self.base_ids[coll] | self.new_ids[coll]

    def drop(self, coll: str, record_id: str, reason: str) -> None:
        self.items[coll] = [r for r in self.items[coll] if r["id"] != record_id]
        self.ledger.note(f"DROP {coll}", f"{record_id}: {reason}")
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
        self.ledger.strip(coll, sorted(set(raw) - set(fields)))
        record = {f: raw[f] for f in fields if f in raw}
        if not isinstance(record["id"], str) or not ID_PATTERN.fullmatch(record["id"]):
            fail(f"{where} has an invalid id {record['id']!r}")
        return record

    def add_new(self, coll: str, raw: Any, where: str) -> dict[str, Any]:
        record = self.project(coll, raw, where)
        rid = record["id"]
        if rid in self.known_ids(coll):
            fail(f"id collision in {coll}: {rid} ({where})")
        self.new_ids[coll].add(rid)
        self.items[coll].append(record)
        return record

    def load_findings(self) -> None:
        for name in FINDINGS_NAMES:
            doc = load_json(FINDINGS_DIR / f"{name}.json")
            if not isinstance(doc, dict):
                fail(f"{name}.json is not an object")
            extra = sorted(set(doc) - set(COLLECTIONS))
            if extra:
                fail(f"{name}.json has unexpected top-level keys {extra}")
            for coll in COLLECTIONS:
                for index, raw in enumerate(doc.get(coll, [])):
                    where = f"{name}.json {coll}[{index}]"
                    if coll == "snapshots":
                        if not isinstance(raw, dict) or not isinstance(
                            raw.get("raw_text_path"), str
                        ):
                            fail(f"{where} has no raw_text_path")
                        self.raw_paths[raw["id"]] = raw["raw_text_path"]
                    record = self.add_new(coll, raw, where)
                    if coll == "snapshots":
                        self.snapshot_sources.add(record["source_id"])
        self.load_illustration()

    def load_illustration(self) -> None:
        doc = load_json(ILLUSTRATION_PATH)
        if not isinstance(doc, dict):
            fail("illustration.json is not an object")
        self.illustration = doc
        extra = set(doc) - {"asset", "view_box", "parts", "hotspots"}
        self.ledger.strip("illustration", sorted(extra))

    # ---- snapshots and claims ------------------------------------------------------------

    def verify_snapshots(self) -> None:
        sources = self.table("sources")
        for snap in [
            s for s in self.items["snapshots"] if s["id"] in self.new_ids["snapshots"]
        ]:
            sid = snap["id"]
            source = sources.get(snap["source_id"])
            if source is None:
                fail(f"snapshot {sid} references unknown source {snap['source_id']}")
            reason = self.disk_check(snap)
            if reason is None and snap["original_url"] != source["url"]:
                reason = "original_url differs from its source url"
            if reason is not None:
                self.drop("snapshots", sid, reason)

    def disk_check(self, snap: dict[str, Any]) -> str | None:
        raw_rel = self.raw_paths[snap["id"]]
        raw_path = (REPO / raw_rel).resolve()
        if not raw_path.is_relative_to(RAW_DIR.resolve()):
            return f"raw_text_path {raw_rel} is outside research/xlab-rs7/raw"
        if not raw_path.is_file():
            return f"raw file {raw_rel} is missing"
        try:
            raw_text = raw_path.read_bytes().decode("utf-8")
        except UnicodeDecodeError:
            return f"raw file {raw_rel} is not UTF-8"
        if snap["content"] not in raw_text:
            return f"content is not an exact substring of {raw_rel}"
        digest = hashlib.sha256(snap["content"].encode("utf-8")).hexdigest()
        if digest != snap["sha256"]:
            return "sha256 does not match the UTF-8 content"
        return None

    def verify_claims(self) -> None:
        snapshots = self.table("snapshots")
        claim_ids = self.known_ids("claims")
        for claim in [
            c for c in self.items["claims"] if c["id"] in self.new_ids["claims"]
        ]:
            cid = claim["id"]
            if claim["subject_id"] not in self.known_ids("nodes"):
                fail(f"claim {cid} has unknown subject {claim['subject_id']}")
            citations = claim["citations"]
            if not isinstance(citations, list) or not citations:
                fail(f"claim {cid} has no citations")
            reasons: list[str] = []
            for citation in citations:
                if not isinstance(citation, dict) or any(
                    f not in citation for f in CITATION_FIELDS
                ):
                    fail(f"claim {cid} has a citation without {list(CITATION_FIELDS)}")
                self.ledger.strip(
                    "citations", sorted(set(citation) - set(CITATION_FIELDS))
                )
                if citation["source_id"] not in self.known_ids("sources"):
                    fail(f"claim {cid} cites unknown source {citation['source_id']}")
                snap = snapshots.get(citation["snapshot_id"])
                if snap is None:
                    if citation["snapshot_id"] in self.dropped_snapshots:
                        reasons.append(
                            f"cites dropped snapshot {citation['snapshot_id']}"
                        )
                        continue
                    fail(
                        f"claim {cid} cites unknown snapshot {citation['snapshot_id']}"
                    )
                if snap["source_id"] != citation["source_id"]:
                    fail(
                        f"claim {cid} cites snapshot {snap['id']} under the wrong source"
                    )
                if citation["quote"] not in snap["content"]:
                    reasons.append(f"quote is not a substring of snapshot {snap['id']}")
            for other in claim["premise_claim_ids"] + claim["conflicts_with"]:
                if other not in claim_ids:
                    fail(f"claim {cid} references unknown claim {other}")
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
                if claim[field] not in ENUMS[field]:
                    fail(f"claim {cid} has invalid {field} {claim[field]!r}")
            kinds = {sources[c["source_id"]]["kind"] for c in claim["citations"]}
            if claim["tier"] == "probable":
                if (
                    claim["status"] != "industry_typical"
                    or claim["scope"] != "industry_context"
                ):
                    self.ledger.note(
                        "NORMALISE probable",
                        f"{cid}: status {claim['status']} / scope {claim['scope']} set to "
                        "industry_typical / industry_context",
                    )
                    claim["status"] = "industry_typical"
                    claim["scope"] = "industry_context"
                continue
            if (
                claim["status"] == "industry_typical"
                or claim["scope"] == "industry_context"
            ):
                fail(f"claim {cid} is cited but carries industry-level status or scope")
            if (
                claim["status"] == "manufacturer_claim"
                and not kinds & MANUFACTURER_KINDS
            ):
                self.ledger.note(
                    "NORMALISE status",
                    f"{cid}: manufacturer_claim -> documented; cited sources are "
                    f"{', '.join(sorted(kinds))}, not a manufacturer",
                )
                claim["status"] = "documented"
            if (
                claim["status"] == "documented"
                and kinds
                and kinds <= MANUFACTURER_OR_OWNER_KINDS
            ):
                fail(f"claim {cid} is documented only by manufacturer or owner sources")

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
            if (
                source["id"] in self.snapshot_sources
                and source["id"] not in live_snapshot_sources
            ):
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
            if place["id"] in new["places"] and not (
                place["node_ids"] and place["claim_ids"]
            ):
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
            unnamed = [
                end for end in ends if not place_claims[end] & set(route["claim_ids"])
            ]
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
            + [
                ("route", r, ("from_place_id", "to_place_id"), places)
                for r in self.items["routes"]
            ]
            + [("gap", g, ("node_ids",), nodes) for g in self.items["gaps"]]
            + [("chapter", c, ("node_ids",), nodes) for c in self.items["chapters"]]
        )
        for kind, record, keys, live in checks:
            for key in keys:
                values = record[key] if isinstance(record[key], list) else [record[key]]
                for value in values:
                    if value is not None and value not in live:
                        fail(
                            f"{kind} {record['id']} references a missing {key} {value}"
                        )
        for claim_owner in (
            self.items["processes"] + self.items["routes"] + self.items["edges"]
        ):
            for cid in claim_owner["claim_ids"]:
                if cid not in claims:
                    fail(f"{claim_owner['id']} references a missing claim {cid}")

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
            endpoint_kinds = {
                nodes[edge["source"]]["kind"],
                nodes[edge["target"]]["kind"],
            }
            if endpoint_kinds & FIRM_KINDS:
                probable = [
                    c for c in edge["claim_ids"] if claims[c]["tier"] == "probable"
                ]
                if probable:
                    edge["claim_ids"] = [
                        c for c in edge["claim_ids"] if c not in probable
                    ]
                    self.ledger.note(
                        "D3 removed probable claims from edge",
                        f"{edge['id']}: {', '.join(probable)} (edge touches an actor or facility)",
                    )
        self.prune()
        self.reject_probable_firm_edges()

    def reject_probable_firm_edges(self) -> None:
        nodes = self.table("nodes")
        claims = self.table("claims")
        for edge in self.items["edges"]:
            touches = {
                nodes[edge["source"]]["kind"],
                nodes[edge["target"]]["kind"],
            } & FIRM_KINDS
            if touches and any(
                claims[c]["tier"] == "probable" for c in edge["claim_ids"]
            ):
                fail(f"edge {edge['id']} still has a probable claim on a firm endpoint")

    def normalise_routes(self) -> None:
        claims = self.table("claims")
        for route in self.items["routes"]:
            if route["mode"] not in ENUMS["mode"]:
                fail(f"route {route['id']} has invalid mode {route['mode']!r}")
            all_cited = all(claims[c]["tier"] == "cited" for c in route["claim_ids"])
            tier = "cited" if all_cited else "probable"
            if route["tier"] != tier:
                self.ledger.note(
                    "ROUTE tier", f"{route['id']}: {route['tier']} -> {tier} (D2)"
                )
                route["tier"] = tier

    def normalise_places(self) -> None:
        claims = self.table("claims")
        for place in self.items["places"]:
            if not COUNTRY_PATTERN.fullmatch(place["country"]):
                fail(f"place {place['id']} has invalid country {place['country']!r}")
            if not (-90 <= place["lat"] <= 90 and -180 <= place["lon"] <= 180):
                fail(f"place {place['id']} has coordinates outside the valid range")
            only_probable = all(
                claims[c]["tier"] == "probable" for c in place["claim_ids"]
            )
            if only_probable and place["precision"] == "city":
                note = place.get("coordinate_note", "").rstrip()
                place["precision"] = "country"
                place["coordinate_note"] = (
                    f"{note} Precision lowered to country: its only evidence is industry-level "
                    "and names no city."
                ).strip()
                self.ledger.note("R13 precision", f"{place['id']}: city -> country")

    def check_processes(self) -> None:
        seen: set[tuple[str, int]] = set()
        for step in self.items["processes"]:
            key = (step["node_id"], step["order"])
            if not isinstance(step["order"], int) or step["order"] < 1:
                fail(f"process {step['id']} has an invalid order")
            if key in seen:
                fail(
                    f"process order {step['order']} repeats for node {step['node_id']}"
                )
            seen.add(key)

    def build_chapters(self) -> None:
        nodes = self.known_ids("nodes")
        claims = self.known_ids("claims")
        for chapter in NEW_CHAPTERS:
            for ref in chapter["node_ids"]:
                if ref not in nodes:
                    fail(f"chapter {chapter['id']} references unknown node {ref}")
            for ref in chapter["claim_ids"]:
                if ref not in claims:
                    fail(f"chapter {chapter['id']} references unknown claim {ref}")
            if chapter["id"] in self.known_ids("chapters"):
                fail(f"id collision in chapters: {chapter['id']}")
            self.new_ids["chapters"].add(chapter["id"])
            self.items["chapters"].append(copy.deepcopy(chapter))

    # ---- illustration and top level ------------------------------------------------------

    def apply_illustration(self) -> dict[str, Any]:
        nodes = self.table("nodes")
        svg = SVG_PATH.read_text(encoding="utf-8")
        parts: list[dict[str, Any]] = []
        groups: set[str] = set()
        for index, part in enumerate(self.illustration.get("parts", [])):
            node = nodes.get(part.get("node_id"))
            if node is None or node["kind"] not in ("product", "component"):
                fail(
                    f"illustration part {index} references a node that is not product or component"
                )
            group = part.get("group_id")
            if not isinstance(group, str) or group in groups:
                fail(f"illustration part {index} has a missing or duplicate group_id")
            if f'id="{group}"' not in svg:
                fail(f"group_id {group} is not an id in {SVG_PATH.name}")
            explode = part.get("explode", {})
            if not isinstance(explode.get("dx"), (int, float)) or not isinstance(
                explode.get("dy"), (int, float)
            ):
                fail(f"illustration part {index} has a non-numeric explode")
            groups.add(group)
            parts.append(
                {
                    "node_id": part["node_id"],
                    "group_id": group,
                    "explode": {"dx": explode["dx"], "dy": explode["dy"]},
                }
            )
        hotspots = self.illustration.get("hotspots", {})
        if not isinstance(hotspots, dict):
            fail("illustration hotspots must be an object keyed by node id")
        for node_id, spot in hotspots.items():
            node = nodes.get(node_id)
            if node is None:
                fail(f"hotspot for unknown node {node_id}")
            x, y = spot["x"], spot["y"]
            if not all(isinstance(v, (int, float)) and 0 <= v <= 100 for v in (x, y)):
                fail(f"hotspot for {node_id} is outside 0 to 100")
            node["hotspot"] = {"x": x, "y": y}
        view_box = self.illustration.get("view_box")
        asset = self.illustration.get("asset")
        if not isinstance(asset, str) or not asset or "/" in asset:
            fail("illustration asset must be a bare file name")
        if (
            not isinstance(view_box, list)
            or len(view_box) != 2
            or any(not isinstance(v, (int, float)) or v <= 0 for v in view_box)
        ):
            fail("illustration view_box must be two positive numbers")
        self.ledger.note(
            "ILLUSTRATION", f"{len(parts)} parts, {len(hotspots)} hotspots applied"
        )
        return {"asset": asset, "view_box": view_box, "parts": parts}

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
            if (
                hashlib.sha256(snap["content"].encode("utf-8")).hexdigest()
                != snap["sha256"]
            ):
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
            if (
                claim["tier"] == "probable"
                and nodes[claim["subject_id"]]["kind"] in FIRM_KINDS
            ):
                problems.append(f"probable claim {claim['id']} pinned on a firm")
            for cit in claim["citations"]:
                snap = snapshots.get(cit["snapshot_id"])
                if snap is None or cit["quote"] not in snap["content"]:
                    problems.append(f"claim {claim['id']} quote does not verify")
                elif cit["source_id"] != snap["source_id"]:
                    problems.append(f"claim {claim['id']} citation source mismatch")
            for other_id in claim["conflicts_with"]:
                if (
                    other_id not in claims
                    or claim["id"] not in claims[other_id]["conflicts_with"]
                ):
                    problems.append(
                        f"conflict {claim['id']} <-> {other_id} not reciprocal"
                    )
            for other_id in claim["premise_claim_ids"]:
                if other_id not in claims:
                    problems.append(f"claim {claim['id']} premise {other_id} unknown")
        for node in nodes.values():
            if node["kind"] not in ENUMS["node_kind"]:
                problems.append(f"node {node['id']} kind invalid")
            tier = node["chain_tier"]
            allowed = {
                "product": {0},
                "component": {1},
                "material": {3},
                "facility": {2, 3},
                "actor": {0, 1, 2, 3, None},
            }[node["kind"]]
            if tier not in allowed:
                problems.append(
                    f"node {node['id']} chain_tier {tier} invalid for {node['kind']}"
                )
            for ref in node["claim_ids"]:
                if ref not in claims:
                    problems.append(f"node {node['id']} references unknown claim {ref}")
        for place in places.values():
            for node_id in place["node_ids"]:
                if node_id not in nodes:
                    problems.append(
                        f"place {place['id']} references unknown node {node_id}"
                    )
        for edge in bundle["edges"]:
            for end in (edge["source"], edge["target"]):
                if end not in nodes:
                    problems.append(f"edge {edge['id']} endpoint {end} unknown")
            if not edge["claim_ids"]:
                problems.append(f"edge {edge['id']} has no claim")
        for route in bundle["routes"]:
            if (
                route["from_place_id"] not in places
                or route["to_place_id"] not in places
            ):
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
            if spot is not None and not all(
                0 <= spot[axis] <= 100 for axis in ("x", "y")
            ):
                problems.append(f"hotspot of {node['id']} out of range")
        if problems:
            fail("final bundle failed its own checks:\n  " + "\n  ".join(problems))

    # ---- assembly ------------------------------------------------------------------------

    def assemble(self) -> dict[str, Any]:
        self.load_findings()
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

        for node in self.items["nodes"]:
            node["claim_ids"] = list(dict.fromkeys(node["claim_ids"]))

        bundle: dict[str, Any] = {}
        for key, value in self.base.items():
            if key in COLLECTIONS or key in (
                "illustration",
                "researched_at",
                "product_scope",
            ):
                continue
            bundle[key] = value
        bundle["researched_at"] = self.latest_snapshot_time()
        bundle["product_scope"] = (
            f"{self.base['product_scope']} {PROBABLE_SCOPE_SENTENCE}"
        )
        bundle["illustration"] = illustration
        for coll in COLLECTIONS:
            bundle[coll] = [self.ordered(coll, r) for r in self.items[coll]]
        ordered_bundle = {key: bundle[key] for key in self.ordered_top_keys(bundle)}
        self.verify_final(ordered_bundle)
        return ordered_bundle

    def ordered_top_keys(self, bundle: dict[str, Any]) -> list[str]:
        base_order = list(self.base.keys())
        return [k for k in base_order if k in bundle] + [
            k for k in bundle if k not in base_order
        ]

    def ordered(self, coll: str, record: dict[str, Any]) -> dict[str, Any]:
        fields, _ = FIELDS[coll]
        out = {f: record[f] for f in fields if f in record}
        if coll == "claims":
            out["citations"] = [
                {f: cit[f] for f in CITATION_FIELDS} for cit in record["citations"]
            ]
        return out

    def report(self, bundle: dict[str, Any]) -> None:
        for kind in sorted(self.ledger.events):
            events = self.ledger.events[kind]
            print(f"{kind} ({len(events)})")
            for event in events:
                print(f"  {event}")
        if self.ledger.stripped:
            print("STRIPPED non-contract keys")
            for name, count in sorted(self.ledger.stripped.items()):
                print(f"  {name}: {count}")
        print("SUMMARY")
        for coll in COLLECTIONS:
            print(f"  {coll}: {len(bundle[coll])}")
        print_summary(bundle)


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
    uncited = [
        s["id"]
        for s in bundle["snapshots"]
        if not any(
            cit["snapshot_id"] == s["id"]
            for c in bundle["claims"]
            for cit in c["citations"]
        )
    ]
    print("SNAPSHOTS not cited by any claim:", len(uncited))
    print("CHAPTERS:", [c["id"] for c in bundle["chapters"]])
    print("HERO PARTS")
    for hero in bundle["hero_node_ids"]:
        print_hero(hero, bundle, nodes)


SUPPLY_RELATIONSHIPS = frozenset(
    {"made_by", "made_from", "made_at", "supplied_by", "named_material_brand"}
)


def upstream(node_id: str, edges: list[dict[str, Any]]) -> list[str]:
    """Nodes reached by walking supply edges upstream from node_id, nearest first.

    Brand-level and context edges are not walked: a brand named in a listing is not a supplier.
    """
    order: list[str] = []
    frontier = [node_id]
    seen = {node_id}
    while frontier:
        current = frontier.pop(0)
        for edge in edges:
            if edge["relationship"] not in SUPPLY_RELATIONSHIPS:
                continue
            if edge["target"] == current and edge["source"] not in seen:
                seen.add(edge["source"])
                order.append(edge["source"])
                frontier.append(edge["source"])
    return order


def print_hero(
    hero: str, bundle: dict[str, Any], nodes: dict[str, dict[str, Any]]
) -> None:
    placed = {n for p in bundle["places"] for n in p["node_ids"]}
    place_of: dict[str, list[str]] = {}
    for p in bundle["places"]:
        for n in p["node_ids"]:
            place_of.setdefault(n, []).append(p["id"])
    chain = upstream(hero, bundle["edges"])
    print(f"  {hero} ({nodes[hero]['label']})")
    for tier_label, wanted in (("tier 2", 2), ("tier 3", 3)):
        rows = [n for n in chain if nodes[n]["chain_tier"] == wanted]
        located = [n for n in rows if n in placed]
        print(f"    {tier_label}: {len(rows)} linked, {len(located)} with a map place")
        for n in rows:
            where = ", ".join(place_of.get(n, [])) or "NO MAP PLACE"
            print(f"      {n} [{nodes[n]['kind']}] -> {where}")
    actors = [n for n in chain if nodes[n]["kind"] == "actor"]
    print(
        "    actors upstream (chain_tier null):",
        ", ".join(
            f"{n}{' -> ' + ', '.join(place_of[n]) if n in place_of else ' (no place)'}"
            for n in actors
        )
        or "none",
    )
    brand_only = sorted(
        {
            e["source"]
            for e in bundle["edges"]
            if e["target"] == hero and e["relationship"] not in SUPPLY_RELATIONSHIPS
        }
    )
    print(
        "    brand or context links into this hero (not walked):",
        ", ".join(brand_only) or "none",
    )
    routes = [r["id"] for r in bundle["routes"] if hero in r["node_ids"]]
    print("    routes for this hero:", ", ".join(routes) or "none")


def write_index(bundles: list[Path]) -> str:
    entries = []
    for path in bundles:
        doc = load_json(path)
        entries.append(
            {"id": doc["id"], "title": doc["title"], "subtitle": doc["subtitle"]}
        )
    entries.sort(key=lambda e: e["id"])
    return json.dumps(entries, ensure_ascii=False, indent=2) + "\n"


def write_if_changed(path: Path, text: str) -> bool:
    if path.exists() and path.read_text(encoding="utf-8") == text:
        return False
    path.write_text(text, encoding="utf-8", newline="\n")
    return True


def main() -> None:
    merge = Merge()
    bundle = merge.assemble()
    text = json.dumps(bundle, ensure_ascii=False, indent=2) + "\n"
    merge.report(bundle)
    changed = write_if_changed(BUNDLE_PATH, text)
    bundle_paths = sorted(PRODUCT_DIR.glob("*/bundle.json"))
    index_changed = write_if_changed(INDEX_PATH, write_index(bundle_paths))
    print(
        f"WROTE {BUNDLE_PATH.relative_to(REPO)}: {'changed' if changed else 'unchanged'}"
    )
    print(
        f"WROTE {INDEX_PATH.relative_to(REPO)}: {'changed' if index_changed else 'unchanged'}"
    )


if __name__ == "__main__":
    main()
