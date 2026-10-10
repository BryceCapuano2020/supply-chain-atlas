"""Strict JSON parsing and the canonical bundle hash."""

from __future__ import annotations

import hashlib
import json
from typing import Any


def strict_json_loads(text: str) -> Any:
    """Parse standard JSON, rejecting duplicate object keys and NaN/Infinity."""

    def object_from_pairs(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
        result: dict[str, Any] = {}
        for key, value in pairs:
            if key in result:
                raise ValueError(f"Duplicate JSON object key: {key}")
            result[key] = value
        return result

    def reject_constant(value: str) -> None:
        raise ValueError(f"Invalid JSON numeric constant: {value}")

    return json.loads(text, object_pairs_hook=object_from_pairs, parse_constant=reject_constant)


def canonical_sha256(value: object) -> str:
    """SHA-256 of sorted-key, compact, UTF-8 JSON. Raises ValueError or TypeError if not JSON."""
    data = json.dumps(
        value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False
    ).encode("utf-8")
    return hashlib.sha256(data).hexdigest()


def text_sha256(text: str) -> str | None:
    """SHA-256 of the exact UTF-8 bytes, or None if the text has lone surrogates."""
    try:
        return hashlib.sha256(text.encode("utf-8")).hexdigest()
    except UnicodeEncodeError:
        return None
