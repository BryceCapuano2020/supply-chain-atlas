"""Display text, conflicts and the registry fields of contract 2.2.

display_control, display_whitespace, display_markup, display_length  every text a reader sees
                                       (see display.py for the rule and the limits below)
conflict_subject, conflict_predicate,  two claims linked by conflicts_with share a subject and a
conflict_value                         predicate, and each disputed value is at most 80 characters
registry_id_shape, registry_kind,      the registry ids a 2.2 bundle carries (see registry.py for
registry_required, registry_marker,    the catalogue-wide checks against the registry files)
registry_reason, registry_conflict
"""

from __future__ import annotations

from typing import Any

from scv_validator.common import has_meaning
from scv_validator.context import Context
from scv_validator.display import display_problems
from scv_validator.vocab import (
    CONFLICT_VALUE_MAX_CHARS,
    MAKER_ID_PATTERN,
    PLACE_ID_PATTERN,
    REGISTRY_LOCAL,
    REGISTRY_NOTE_MAX_CHARS,
)

# Limits for the text a reader sees, in code points. None means the field has a rule of its own
# (summary, category and journey titles have length rules in rules_v4) and only the markup rules
# apply here.
NAME_MAX = 80
# A claim value is a short fact, and 57 of the first item's are longer than 80 characters (the
# longest is 157). A conflicting value keeps the stricter CONFLICT_VALUE_MAX_CHARS.
VALUE_MAX = 160
SHORT_MAX = 120
LINE_MAX = 160
TEXT_MAX = 400


def _displayed(ctx: Context) -> list[tuple[str, object, int | None]]:
    """Every (path, value, limit) a reader sees. Quotes are excerpts of a source and are exempt."""
    bundle = ctx.bundle
    out: list[tuple[str, object, int | None]] = [
        ("$.title", bundle.get("title"), SHORT_MAX),
        ("$.subtitle", bundle.get("subtitle"), LINE_MAX),
        ("$.product_scope", bundle.get("product_scope"), TEXT_MAX),
        ("$.category", bundle.get("category"), None),
        ("$.summary", bundle.get("summary"), None),
    ]
    journey = bundle.get("journey")
    if isinstance(journey, dict):
        for key in ("explode_title", "overview_title"):
            out.append((f"$.journey.{key}", journey.get(key), None))
    for i, node in ctx.dict_items("nodes"):
        path = f"$.nodes[{i}]"
        out.append((f"{path}.label", node.get("label"), NAME_MAX))
        out.append((f"{path}.category", node.get("category"), NAME_MAX))
        if "registry_reason" in node:
            out.append(
                (f"{path}.registry_reason", node["registry_reason"], REGISTRY_NOTE_MAX_CHARS)
            )
    for i, place in ctx.dict_items("places"):
        path = f"$.places[{i}]"
        out.append((f"{path}.label", place.get("label"), NAME_MAX))
        if "coordinate_note" in place:
            out.append((f"{path}.coordinate_note", place["coordinate_note"], TEXT_MAX))
        if "registry_reason" in place:
            out.append(
                (f"{path}.registry_reason", place["registry_reason"], REGISTRY_NOTE_MAX_CHARS)
            )
    for i, claim in ctx.dict_items("claims"):
        path = f"$.claims[{i}]"
        out.append((f"{path}.predicate", claim.get("predicate"), NAME_MAX))
        out.append((f"{path}.value", claim.get("value"), VALUE_MAX))
        out.append((f"{path}.statement", claim.get("statement"), TEXT_MAX))
        citations = claim.get("citations")
        for j, citation in enumerate(citations if isinstance(citations, list) else []):
            if isinstance(citation, dict):
                out.append((f"{path}.citations[{j}].locator", citation.get("locator"), LINE_MAX))
    for i, source in ctx.dict_items("sources"):
        out.append((f"$.sources[{i}].title", source.get("title"), LINE_MAX))
        out.append((f"$.sources[{i}].publisher", source.get("publisher"), SHORT_MAX))
    for i, step in ctx.dict_items("processes"):
        out.append((f"$.processes[{i}].title", step.get("title"), SHORT_MAX))
        out.append((f"$.processes[{i}].summary", step.get("summary"), TEXT_MAX))
    for i, chapter in ctx.dict_items("chapters"):
        out.append((f"$.chapters[{i}].title", chapter.get("title"), SHORT_MAX))
    for i, gap in ctx.dict_items("gaps"):
        out.append((f"$.gaps[{i}].title", gap.get("title"), NAME_MAX))
        out.append((f"$.gaps[{i}].description", gap.get("description"), TEXT_MAX))
    return out


def check_display_text(ctx: Context) -> None:
    """Every displayed text is plain: no control or format characters, no markup, and within its
    length. Applies to every schema version, because the app shows every version it reads."""
    for path, value, limit in _displayed(ctx):
        if not isinstance(value, str):
            continue
        for code, message in display_problems(value, limit):
            ctx.findings.add(code, path, f"Displayed text {message}")


def check_conflict_pairs(ctx: Context) -> None:
    """K1 (M5): conflicting claims are about the same subject and predicate, with short values."""
    claims = ctx.maps["claims"]
    for i, claim in ctx.dict_items("claims"):
        cid = claim.get("id")
        conflicts = claim.get("conflicts_with")
        if not isinstance(cid, str) or not isinstance(conflicts, list) or not conflicts:
            continue
        path = f"$.claims[{i}]"
        if isinstance(claim.get("value"), str) and len(claim["value"]) > CONFLICT_VALUE_MAX_CHARS:
            ctx.findings.add(
                "conflict_value",
                f"{path}.value",
                f"A conflicting value may be at most {CONFLICT_VALUE_MAX_CHARS} characters.",
            )
        for ref in conflicts:
            other = claims.get(ref) if isinstance(ref, str) else None
            if other is None or ref == cid or cid > ref:
                continue
            if other.get("subject_id") != claim.get("subject_id"):
                ctx.findings.add(
                    "conflict_subject",
                    f"{path}.conflicts_with",
                    "Conflicting claims must have the same subject_id.",
                )
            if other.get("predicate") != claim.get("predicate"):
                ctx.findings.add(
                    "conflict_predicate",
                    f"{path}.conflicts_with",
                    "Conflicting claims must have the same predicate, so values sit side by side.",
                )


def _check_shape(ctx: Context, path: str, value: object, pattern: Any, prefix: str) -> None:
    if not isinstance(value, str) or pattern.fullmatch(value) is None:
        ctx.findings.add(
            "registry_id_shape",
            path,
            f"A registry id is a lowercase slug starting with '{prefix}', such as "
            f"{prefix}example-name.",
        )


def _check_marker(ctx: Context, path: str, record: dict[str, Any], has_id: bool) -> None:
    """The local marker: registry is "local", it carries a reason, and it excludes a registry id."""
    marker = record.get("registry")
    if "registry" in record and marker != REGISTRY_LOCAL:
        ctx.findings.add(
            "registry_marker",
            f"{path}.registry",
            f"registry may only be '{REGISTRY_LOCAL}', for an entity that has no registry record.",
        )
    if "registry_reason" in record:
        reason = record["registry_reason"]
        if marker != REGISTRY_LOCAL:
            ctx.findings.add(
                "registry_reason",
                f"{path}.registry_reason",
                f"registry_reason belongs with registry '{REGISTRY_LOCAL}'.",
            )
        elif not isinstance(reason, str) or not has_meaning(reason):
            ctx.findings.add(
                "registry_reason",
                f"{path}.registry_reason",
                "registry_reason must say why the entity has no registry record.",
            )
    if marker == REGISTRY_LOCAL and has_id:
        ctx.findings.add(
            "registry_conflict",
            path,
            "An entity has a registry id or is local, not both.",
        )
    if marker == REGISTRY_LOCAL and "registry_reason" not in record:
        ctx.findings.add(
            "registry_reason",
            f"{path}.registry_reason",
            "A local entity needs a registry_reason saying why it has no registry record.",
        )


def check_registry_fields(ctx: Context) -> None:
    """Schema 2.2: an actor needs a maker record, and a place needs a place record, unless it is
    marked local with a reason. Only actors and facilities carry a maker id, and only facilities
    carry a place id. Cross-catalogue checks (the ids exist, the labels agree) are in registry.py.
    """
    if ctx.bundle.get("schema_version") != "2.2":
        return
    for i, node in ctx.dict_items("nodes"):
        path = f"$.nodes[{i}]"
        kind = node.get("kind")
        if "registry_id" in node:
            if kind not in ("actor", "facility"):
                ctx.findings.add(
                    "registry_kind",
                    f"{path}.registry_id",
                    "registry_id belongs on an actor or facility node.",
                )
            _check_shape(ctx, f"{path}.registry_id", node["registry_id"], MAKER_ID_PATTERN, "mk-")
        if "place_registry_id" in node:
            if kind != "facility":
                ctx.findings.add(
                    "registry_kind",
                    f"{path}.place_registry_id",
                    "place_registry_id belongs on a facility node.",
                )
            _check_shape(
                ctx, f"{path}.place_registry_id", node["place_registry_id"], PLACE_ID_PATTERN, "pl-"
            )
        if ("registry" in node or "registry_reason" in node) and kind != "actor":
            ctx.findings.add(
                "registry_kind",
                f"{path}.registry",
                "The registry marker belongs on an actor node or a place.",
            )
        _check_marker(ctx, path, node, "registry_id" in node)
        if kind == "actor" and "registry_id" not in node and node.get("registry") != REGISTRY_LOCAL:
            ctx.findings.add(
                "registry_required",
                path,
                "An actor needs a registry_id, or registry 'local' with a registry_reason.",
            )
    for i, place in ctx.dict_items("places"):
        path = f"$.places[{i}]"
        if "registry_id" in place:
            _check_shape(ctx, f"{path}.registry_id", place["registry_id"], PLACE_ID_PATTERN, "pl-")
        _check_marker(ctx, path, place, "registry_id" in place)
        if "registry_id" not in place and place.get("registry") != REGISTRY_LOCAL:
            ctx.findings.add(
                "registry_required",
                path,
                "A place needs a registry_id, or registry 'local' with a registry_reason.",
            )
