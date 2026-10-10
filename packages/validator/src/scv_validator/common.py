"""Scalar, identifier, array and reference checks shared by every rule module."""

from __future__ import annotations

import re
from collections.abc import Iterable
from collections.abc import Set as AbstractSet
from datetime import datetime
from typing import Any, TypeGuard
from urllib.parse import urlsplit

from scv_validator.report import Findings

ID_PATTERN = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,127}")
COUNTRY_PATTERN = re.compile(r"[A-Z]{2}")

Entities = dict[str, dict[str, Any]]


def is_int(value: object) -> TypeGuard[int]:
    return isinstance(value, int) and not isinstance(value, bool)


def is_number(value: object) -> TypeGuard[int | float]:
    return isinstance(value, int | float) and not isinstance(value, bool)


def is_text(value: object) -> TypeGuard[str]:
    return isinstance(value, str) and bool(value.strip())


def is_id(value: object) -> TypeGuard[str]:
    return isinstance(value, str) and ID_PATTERN.fullmatch(value) is not None


def is_member(value: object, allowed: AbstractSet[str]) -> TypeGuard[str]:
    """Membership test that never hashes non-strings, so lists and dicts cannot raise."""
    return isinstance(value, str) and value in allowed


def valid_timestamp(value: object) -> bool:
    if not isinstance(value, str) or not value:
        return False
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return False
    return parsed.tzinfo is not None and parsed.utcoffset() is not None


def safe_url(value: object) -> bool:
    """Exact http(s) URL, or None (conversation evidence has no URL)."""
    if value is None:
        return True
    if not isinstance(value, str) or not value or value != value.strip():
        return False
    try:
        parts = urlsplit(value)
    except ValueError:
        return False
    return (
        parts.scheme in ("http", "https")
        and bool(parts.netloc)
        and not parts.username
        and not parts.password
    )


def array_field(bundle: dict[str, Any], name: str, findings: Findings) -> list[Any]:
    value = bundle.get(name)
    if isinstance(value, list):
        return value
    findings.add("required_array", f"$.{name}", f"{name} must be an array.")
    return []


def index_entities(name: str, items: list[Any], findings: Findings) -> Entities:
    """Map valid, unique IDs to their objects. Malformed items are reported and skipped."""
    result: Entities = {}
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
        else:
            result[entity_id] = item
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
