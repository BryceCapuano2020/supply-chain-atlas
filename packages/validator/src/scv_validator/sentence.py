"""The one-sentence rule for a summary (CONTRACT.md, N2).

A summary is one sentence when it is one line, ends with a full stop, has no ellipsis, and has no
sentence break inside. A break is a full stop, question mark or exclamation mark, followed by
optional closing marks, optional spaces, optional opening marks and then an uppercase letter. A
full stop between two digits is a decimal point, and a full stop inside one of ABBREVIATIONS is not
a break. scripts/merge_findings.py and apps/web/src/contract/schema.ts implement the same rule, and
all three read the same vectors in tests/vectors/summary.json.
"""

from __future__ import annotations

import re
import unicodedata

CLOSING_MARKS = "\"'”’)]"
OPENING_MARKS = "\"'“‘(["
ABBREVIATION = re.compile(r"(?<![A-Za-z])(?:vs\.|No\.|Co\.|Inc\.|Ltd\.|St\.|U\.S\.)")
LINE_BREAKS = frozenset("\r\n  ")
ELLIPSES = ("...", "…")
SENTENCE_MARKS = frozenset(".!?")


def _is_space(ch: str) -> bool:
    return ch in "\t\v\f" or unicodedata.category(ch) == "Zs"


def _is_digit(text: str, index: int) -> bool:
    return 0 <= index < len(text) and "0" <= text[index] <= "9"


def _starts_sentence(text: str, index: int) -> bool:
    """True when the marks after a break reach an uppercase letter."""
    end = len(text)
    while index < end and text[index] in CLOSING_MARKS:
        index += 1
    while index < end and _is_space(text[index]):
        index += 1
    while index < end and text[index] in OPENING_MARKS:
        index += 1
    return index < end and unicodedata.category(text[index]) == "Lu"


def is_one_sentence(text: str) -> bool:
    """True when the text is one sentence under the rule above. An empty text is not."""
    if not text.endswith("."):
        return False
    if any(ch in LINE_BREAKS for ch in text) or any(mark in text for mark in ELLIPSES):
        return False
    exempt: set[int] = set()
    for match in ABBREVIATION.finditer(text):
        exempt.update(i for i in range(match.start(), match.end()) if text[i] == ".")
    for index, ch in enumerate(text):
        if ch not in SENTENCE_MARKS or index in exempt:
            continue
        if ch == "." and _is_digit(text, index - 1) and _is_digit(text, index + 1):
            continue
        if _starts_sentence(text, index + 1):
            return False
    return True
