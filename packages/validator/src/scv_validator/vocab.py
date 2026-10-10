"""Contract vocabulary for schema 2.0 bundles."""

from __future__ import annotations

SCHEMA_VERSION = "2.0"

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
