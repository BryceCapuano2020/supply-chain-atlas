"""Contract vocabulary for schema 2.0 and 2.1 bundles."""

from __future__ import annotations

# The version this gate writes and the newest it knows. 2.0 is still accepted; 2.1 adds the catalog
# fields (see rules_v4). A later 2.x is additive: the app accepts every 2.x it knows (CONTRACT.md).
SCHEMA_VERSION = "2.1"
SCHEMA_VERSIONS = frozenset({"2.0", "2.1"})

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
# Keys that schema 2.1 adds to a bundle and to a node. A 2.0 bundle may not carry them (R18).
V21_BUNDLE_KEYS = frozenset({"number", "category", "summary", "revised_at", "journey"})
V21_NODE_KEYS = frozenset({"lead_claim_ids"})
