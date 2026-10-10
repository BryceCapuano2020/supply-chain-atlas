"""Entry point for the integrity gate.

Passing this gate means the bundle is internally consistent with the retained evidence it
supplies. It does not establish that a source's assertions are true or that the source itself
is authoritative. ``bundle_sha256`` identifies the canonical parsed JSON value (sorted keys,
compact separators, UTF-8), so insignificant source-file formatting does not change it.
"""

from __future__ import annotations

import hashlib
from datetime import UTC, datetime

from scv_validator import hardening, rules_v1, rules_v2, rules_v3, rules_v4, rules_v5
from scv_validator.context import Context
from scv_validator.jsonio import canonical_sha256
from scv_validator.report import Findings, Report, make_report

_NULL_SHA256 = hashlib.sha256(b"null").hexdigest()
_INVALID_VALUE_SHA256 = hashlib.sha256(b"invalid-json-value").hexdigest()


def validate_bundle(bundle: object, *, now: datetime | None = None) -> Report:
    """Check a parsed bundle. Never raises for malformed input; problems become findings.

    ``now`` is the validation moment, used for the future-timestamp check. It defaults to the
    current time and exists so tests can fix it.
    """
    findings = Findings()
    if not isinstance(bundle, dict):
        findings.add("bundle_type", "$", "Bundle must be a JSON object.")
        return make_report(
            findings, checked_claims=0, checked_snapshots=0, bundle_sha256=_NULL_SHA256
        )

    moment = datetime.now(UTC) if now is None else now
    hardening.check_non_finite(bundle, findings)
    bundle_hash = _bundle_hash(bundle, findings)
    ctx = Context.build(bundle, findings, moment)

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
    rules_v3.check_industry_citations(ctx)
    rules_v3.check_node_claim_subjects(ctx)
    rules_v3.check_probable_via_firms(ctx)
    rules_v3.check_unknown_on_lines(ctx)
    rules_v3.check_inferred_premises(ctx)
    rules_v3.check_edge_self(ctx)
    rules_v3.check_edge_cycles(ctx)
    rules_v3.check_claim_self_conflicts(ctx)
    rules_v4.check_item_fields(ctx)
    rules_v4.check_lead_claims(ctx)
    rules_v4.check_hero_leads(ctx)
    rules_v5.check_display_text(ctx)
    rules_v5.check_conflict_pairs(ctx)
    rules_v5.check_registry_fields(ctx)
    hardening.check_unknown_fields(ctx)
    hardening.check_future_timestamps(ctx)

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
