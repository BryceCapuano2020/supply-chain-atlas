"""The display-text rule (CONTRACT.md, D-text): what a reader sees must be plain text.

A text the app shows holds no control character (Cc), no format character (Cf, which includes bidi
overrides and zero-width characters), and no line or paragraph separator (Zl, Zp). It has no space
at either end, no HTML tag and no HTML entity, and it is no longer than its limit in code points.
The web app implements the same checks in apps/web/src/contract/schema.ts.
"""

from __future__ import annotations

import re
import unicodedata

CONTROL_CATEGORIES = frozenset({"Cc", "Cf", "Zl", "Zp"})
TAG = re.compile(r"<[A-Za-z!/?][^<>]*>")
ENTITY = re.compile(r"&(?:[A-Za-z][A-Za-z0-9]*|#[0-9]+|#[xX][0-9A-Fa-f]+);")


def display_problems(text: str, max_chars: int | None) -> list[tuple[str, str]]:
    """Each (finding code, message) the text breaks. `max_chars` None means no length limit."""
    problems: list[tuple[str, str]] = []
    if any(unicodedata.category(ch) in CONTROL_CATEGORIES for ch in text):
        problems.append(
            ("display_control", "must not hold a control, format or line-separator character.")
        )
    if text and (unicodedata.category(text[0]) == "Zs" or unicodedata.category(text[-1]) == "Zs"):
        problems.append(("display_whitespace", "must not start or end with a space."))
    if TAG.search(text) or ENTITY.search(text):
        problems.append(("display_markup", "must not contain an HTML tag or entity."))
    if max_chars is not None and len(text) > max_chars:
        problems.append(("display_length", f"must be at most {max_chars} characters."))
    return problems
