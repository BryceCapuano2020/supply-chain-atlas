"""Entry point for the integrity gate.

Passing this gate means the bundle is internally consistent with the retained evidence it
supplies. It does not establish that a source's assertions are true or that the source itself
is authoritative. ``bundle_sha256`` identifies the canonical parsed JSON value (sorted keys,
compact separators, UTF-8), so insignificant source-file formatting does not change it.
"""

from __future__ import annotations

import hashlib

from scv_validator import rules_v1, rules_v2
from scv_validator.context import Context
from scv_validator.jsonio import canonical_sha256
from scv_validator.report import Findings, Report, make_report

_NULL_SHA256 = hashlib.sha256(b"null").hexdigest()
_INVALID_VALUE_SHA256 = hashlib.sha256(b"invalid-json-value").hexdigest()


def validate_bundle(bundle: object) -> Report:
    """Check a parsed bundle. Never raises for malformed input; problems become findings."""
    findings = Findings()
    if not isinstance(bundle, dict):
        findings.add("bundle_type", "$", "Bundle must be a JSON object.")
        return make_report(
            findings, checked_claims=0, checked_snapshots=0, bundle_sha256=_NULL_SHA256
        )

    bundle_hash = _bundle_hash(bundle, findings)
    ctx = Context.build(bundle, findings)

    rules_v2.check_schema_version(ctx)
    rules_v1.check_top_level(ctx)
    rules_v1.check_sources(ctx)
    rules_v1.check_snapshots(ctx)
    rules_v1.check_nodes(ctx)
    rules_v1.check_claims(ctx)
    rules_v1.check_premise_cycles(ctx)
    rules_v1.check_edges(ctx)
    rules_v1.check_places_and_chapters(ctx)
    rules_v1.check_gaps(ctx)
    rules_v2.check_claim_tiers(ctx)
    rules_v2.check_nodes(ctx)
    rules_v2.check_countries(ctx)
    rules_v2.check_place_nodes(ctx)
    rules_v2.check_place_precision(ctx)
    rules_v2.check_processes(ctx)
    rules_v2.check_routes(ctx)
    rules_v2.check_hero(ctx)
    rules_v2.check_illustration(ctx)
    rules_v2.check_hero_parts(ctx)
    rules_v2.check_edge_tiers(ctx)

    return make_report(
        findings,
        checked_claims=len(ctx.maps["claims"]),
        checked_snapshots=len(ctx.maps["snapshots"]),
        bundle_sha256=bundle_hash,
    )


def _bundle_hash(bundle: dict[str, object], findings: Findings) -> str:
    try:
        return canonical_sha256(bundle)
    except (TypeError, ValueError, RecursionError):
        findings.add(
            "non_json_value", "$", "Bundle contains a value that cannot be represented as JSON."
        )
        return _INVALID_VALUE_SHA256
