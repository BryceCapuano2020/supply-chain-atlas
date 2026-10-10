"""Contract vocabulary for schema 2.0, 2.1 and 2.2 bundles, and the registry shapes."""

from __future__ import annotations

import re

# The version this gate writes and the newest it knows. Older versions are still accepted; each
# later 2.x is additive, so the app accepts every 2.x it knows (CONTRACT.md, versioning policy).
SCHEMA_VERSION = "2.2"
SCHEMA_VERSIONS = frozenset({"2.0", "2.1", "2.2"})
# Schema versions that carry the catalog fields (2.1 and later).
CATALOG_VERSIONS = frozenset({"2.1", "2.2"})

STATUSES = frozenset(
    {
        "documented",
        "manufacturer_claim",
        "inferred",
        "anecdotal",
        "owner_reported",
        "unknown",
        "industry_typical",
    }
)
SOURCED_STATUSES = frozenset(
    {
        "documented",
        "manufacturer_claim",
        "inferred",
        "anecdotal",
        "owner_reported",
        "industry_typical",
    }
)
SCOPES = frozenset(
    {"published_build", "company_context", "owner_unit", "other_units", "industry_context"}
)
SOURCE_KINDS = frozenset(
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
)
MANUFACTURER_OR_OWNER_KINDS = frozenset(
    {"manufacturer", "manufacturer_catalog", "owner_anecdote", "owner_statement"}
)
# Only these kinds may have no public URL (D1).
NULL_URL_KINDS = frozenset({"owner_statement", "owner_anecdote"})
TIERS = frozenset({"cited", "probable"})
NODE_KINDS = frozenset({"product", "component", "actor", "facility", "material"})
TRANSPORT_MODES = frozenset({"sea", "air", "road", "rail", "unknown"})
# A place used only by probable claims may be pinned no finer than this (R13).
PROBABLE_PRECISIONS = frozenset({"country", "region"})

UNKNOWN_TERMS = (
    "unknown",
    "unverified",
    "not established",
    "unresolved",
    "cannot determine",
    "not identified",
    "not specified",
    "no source",
    "not confirmed",
    "unclear",
)
# Words that make an owner_unit claim an origin assertion (see owner_origin_scope).
ORIGIN_TERMS = (
    "origin",
    "manufactur",
    "factory",
    "assembl",
    "plant",
    "made in",
    "made by",
    "built in",
    "built by",
    "produced",
    "production",
    "sourced",
    "shipped from",
    "country",
)
MAX_SNAPSHOT_CHARS = 20_000
# Schema 2.1 (rules_v4). Lengths count Unicode code points, as the web app does.
SUMMARY_MIN_CHARS = 20
SUMMARY_MAX_CHARS = 160
CATEGORY_MAX_CHARS = 40
JOURNEY_TITLE_MAX_CHARS = 60
LEAD_CLAIMS_MAX = 3
JOURNEY_KEYS = frozenset({"explode_title", "overview_title"})
# Schema 2.1 (N1): the largest catalog number. The app's catalog schema holds the same bound.
NUMBER_MAX = 9999
# Schema 2.1 (K1): the disputed values of two conflicting claims, shown side by side.
CONFLICT_VALUE_MAX_CHARS = 80
# Keys that schema 2.1 adds to a bundle and to a node. A 2.0 bundle may not carry them (R18).
V21_BUNDLE_KEYS = frozenset({"number", "category", "summary", "revised_at", "journey"})
V21_NODE_KEYS = frozenset({"lead_claim_ids"})
# Schema 2.2 (registry): an actor or facility node may name a maker, a facility may name its place,
# and a place names a place record. A local record carries a reason instead (see rules_v5).
V22_NODE_KEYS = frozenset({"registry_id", "place_registry_id", "registry", "registry_reason"})
V22_PLACE_KEYS = frozenset({"registry_id", "registry", "registry_reason"})
REGISTRY_LOCAL = "local"
# Registry ids are stable slugs: a prefix, then lowercase letters and digits joined by hyphens.
MAKER_ID_PATTERN = re.compile(r"mk-[a-z0-9]+(?:-[a-z0-9]+)*")
PLACE_ID_PATTERN = re.compile(r"pl-[a-z0-9]+(?:-[a-z0-9]+)*")
MAKER_KINDS = frozenset({"company", "brand", "retailer"})
REGISTRY_PRECISIONS = frozenset({"city", "district", "region", "country"})
# Two places closer than this with the same label are one place (registry.py).
PLACE_MERGE_METRES = 100.0
# A bundle's copy of a registry coordinate may differ by this many degrees, and no more.
COORDINATE_TOLERANCE_DEGREES = 0.01
REGISTRY_NAME_MAX_CHARS = 80
REGISTRY_NOTE_MAX_CHARS = 400
REGISTRY_ALIASES_MAX = 8
