"""Scalar, identifier, text, URL, array and reference checks shared by every rule module."""

from __future__ import annotations

import json
import math
import re
import unicodedata
from collections.abc import Iterable
from collections.abc import Set as AbstractSet
from datetime import datetime
from pathlib import Path
from typing import Any, TypeGuard
from urllib.parse import urlsplit

from scv_validator.report import Findings

ID_PATTERN = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,127}")
# R5: the ISO 3166-1 alpha-2 codes the gate accepts, read from the table the merge also reads.
ISO_TABLE = Path(__file__).with_name("iso3166.json")
ISO_COUNTRIES: frozenset[str] = frozenset(
    json.loads(ISO_TABLE.read_text(encoding="utf-8"))["countries"]
)


def is_country(value: object) -> bool:
    """True when value is an ISO 3166-1 alpha-2 code in the table, a membership check."""
    return isinstance(value, str) and value in ISO_COUNTRIES


MIN_QUOTE_CHARS = 4
# Control and format characters never belong in a URL or in a displayed text. Line and paragraph
# separators count as whitespace for the purposes of a quote or URL (see is_text_space).
_URL_FORBIDDEN = frozenset({"Cc", "Cf"})
_SPACE_CHARACTERS = frozenset("\t\n\v\f\r")

Entities = dict[str, dict[str, Any]]


def is_text_space(ch: str) -> bool:
    """Whitespace as the contract counts it: tab, line feed, vertical tab, form feed, carriage
    return, or any Unicode space, line or paragraph separator. The web app counts the same set."""
    return ch in _SPACE_CHARACTERS or unicodedata.category(ch) in ("Zs", "Zl", "Zp")


def is_int(value: object) -> TypeGuard[int]:
    return isinstance(value, int) and not isinstance(value, bool)


def is_number(value: object) -> TypeGuard[int | float]:
    """A finite int or float. Booleans are not numbers, and NaN or infinity is rejected."""
    if isinstance(value, bool):
        return False
    if isinstance(value, int):
        return True
    return isinstance(value, float) and math.isfinite(value)


def has_meaning(text: str) -> bool:
    """True when the text holds at least one Unicode letter or digit."""
    return any(
        unicodedata.category(ch)[0] == "L" or unicodedata.category(ch) == "Nd" for ch in text
    )


def check_text(findings: Findings, path: str, value: object, code: str, message: str) -> None:
    """A required text field: missing or empty uses `code`; no letter or digit is R17b."""
    if not isinstance(value, str) or not value:
        findings.add(code, path, message)
    elif not has_meaning(value):
        findings.add(
            "text_not_meaningful",
            path,
            "Text must contain at least one letter or digit; zero-width or blank text is not "
            "evidence.",
        )


def is_id(value: object) -> TypeGuard[str]:
    return isinstance(value, str) and ID_PATTERN.fullmatch(value) is not None


def is_member(value: object, allowed: AbstractSet[str]) -> TypeGuard[str]:
    """Membership test that never hashes non-strings, so lists and dicts cannot raise."""
    return isinstance(value, str) and value in allowed


def parse_timestamp(value: object) -> datetime | None:
    """An ISO-8601 timestamp with a timezone, or None."""
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None or parsed.utcoffset() is None:
        return None
    return parsed


def valid_timestamp(value: object) -> bool:
    return parse_timestamp(value) is not None


def safe_url(value: object) -> bool:
    """Exact http(s) URL with a host and no whitespace, control characters or userinfo.

    Whether null is allowed is decided by the caller.
    """
    if not isinstance(value, str) or not value:
        return False
    if any(is_text_space(ch) or unicodedata.category(ch) in _URL_FORBIDDEN for ch in value):
        return False
    try:
        parts = urlsplit(value)
        _ = parts.port
    except ValueError:
        return False
    return parts.scheme in ("http", "https") and bool(parts.hostname) and "@" not in parts.netloc


def array_field(bundle: dict[str, Any], name: str, findings: Findings) -> list[Any]:
    value = bundle.get(name)
    if isinstance(value, list):
        return value
    findings.add("required_array", f"$.{name}", f"{name} must be an array.")
    return []


def index_entities(name: str, items: list[Any], findings: Findings) -> Entities:
    """Map valid, unique IDs to their objects. Malformed items are reported and skipped.

    An ID that differs from an earlier one only by letter case is `duplicate_id_case`.
    """
    result: Entities = {}
    lowered: dict[str, str] = {}
    for i, item in enumerate(items):
        path = f"$.{name}[{i}]"
        if not isinstance(item, dict):
            findings.add("entity_type", path, f"{name} entries must be objects.")
            continue
        entity_id = item.get("id")
        if not is_id(entity_id):
            findings.add(
                "invalid_id",
                f"{path}.id",
                "ID must contain only letters, digits, underscores, or hyphens.",
            )
            continue
        if entity_id in result:
            findings.add("duplicate_id", f"{path}.id", f"Duplicate {name} id: {entity_id}.")
        elif entity_id.lower() in lowered:
            findings.add(
                "duplicate_id_case",
                f"{path}.id",
                f"{name} id {entity_id} differs only by case from {lowered[entity_id.lower()]}.",
            )
        else:
            result[entity_id] = item
            lowered[entity_id.lower()] = entity_id
    return result


def check_refs(findings: Findings, field: str, refs: object, target: Entities, path: str) -> None:
    if not isinstance(refs, list):
        findings.add("reference_array", path, f"{field} must be an array.")
        return
    for j, ref in enumerate(refs):
        if not isinstance(ref, str) or ref not in target:
            findings.add("missing_reference", f"{path}[{j}]", f"{field} references an unknown ID.")


def non_empty_refs(
    findings: Findings, code: str, field: str, refs: object, target: Entities, path: str
) -> None:
    """Like check_refs, but an absent or empty array is its own finding code."""
    if not isinstance(refs, list) or not refs:
        findings.add(code, path, f"{field} must be a non-empty array.")
        return
    check_refs(findings, field, refs, target, path)


def resolved(refs: Iterable[object], target: Entities) -> list[dict[str, Any]] | None:
    """The target objects for refs, or None if any ref does not resolve."""
    found: list[dict[str, Any]] = []
    for ref in refs:
        if not isinstance(ref, str) or ref not in target:
            return None
        found.append(target[ref])
    return found
