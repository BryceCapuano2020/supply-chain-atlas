#!/usr/bin/env python3
"""Compare bundle quotations with available, private direct-HTTP captures.

This optional audit is separate from the bundle integrity gate. A later page
capture can differ from an earlier research snapshot. A match proves textual
presence in locally retained bytes, not the truth of the publisher's assertion.

Captures are keyed by (source_id, requested_url). When several captures share a key, the one
with the latest retrieved_at is compared.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from datetime import datetime
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
RESEARCH = ROOT / "research"
LIMIT = (
    "Comparison with available later captures; neither absence nor presence establishes "
    "real-world claim truth."
)


def normalized(text: str) -> str:
    return " ".join(text.split())


def _sha256_file(path: Path) -> str | None:
    if not path.is_file():
        return None
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _inside_research(relative: str) -> Path | None:
    """The absolute path for a manifest path, or None if it escapes the research folder."""
    candidate = (ROOT / relative).resolve()
    try:
        candidate.relative_to(RESEARCH.resolve())
    except ValueError:
        return None
    return candidate


def _retrieved(record: dict[str, Any]) -> datetime | None:
    value = record.get("retrieved_at")
    if not isinstance(value, str):
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def read_manifest(path: Path) -> tuple[list[dict[str, Any]], list[dict[str, str]]]:
    """Manifest rows, plus a failure for every line that is not a JSON object."""
    records: list[dict[str, Any]] = []
    failures: list[dict[str, str]] = []
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError:
            failures.append({"path": f"{path}:{number}", "problem": "Manifest line is not JSON"})
            continue
        if isinstance(row, dict):
            records.append(row)
        else:
            failures.append(
                {"path": f"{path}:{number}", "problem": "Manifest line is not an object"}
            )
    return records, failures


def verify_capture(record: dict[str, Any]) -> tuple[str | None, str | None]:
    """The extracted text for a captured record, or the problem that stops it being used."""
    raw_rel = record.get("raw_path")
    if not isinstance(raw_rel, str):
        return None, "Captured row has no raw_path"
    raw = _inside_research(raw_rel)
    if raw is None or _sha256_file(raw) != record.get("raw_sha256"):
        return None, f"Original bytes missing or hash mismatch: {raw_rel}"
    text_rel = record.get("extracted_text_path")
    if not isinstance(text_rel, str):
        return None, None
    extracted = _inside_research(text_rel)
    if extracted is None or _sha256_file(extracted) != record.get("extracted_text_sha256"):
        return None, f"Extracted text missing or hash mismatch: {text_rel}"
    return extracted.read_text(encoding="utf-8"), None


def latest_captures(
    records: list[dict[str, Any]],
) -> tuple[dict[tuple[str, str], tuple[dict[str, Any], str]], list[dict[str, str]]]:
    """Latest verified capture text per (source_id, requested_url)."""
    latest: dict[tuple[str, str], tuple[datetime, dict[str, Any], str]] = {}
    failures: list[dict[str, str]] = []
    for record in records:
        if record.get("status") != "captured":
            continue
        source_id = record.get("source_id")
        requested = record.get("requested_url")
        when = _retrieved(record)
        if not isinstance(source_id, str) or not isinstance(requested, str) or when is None:
            failures.append(
                {"path": str(record.get("raw_path", "?")), "problem": "Row is incomplete"}
            )
            continue
        text, problem = verify_capture(record)
        if problem is not None or text is None:
            if problem is not None:
                failures.append({"path": str(record.get("raw_path", "?")), "problem": problem})
            continue
        key = (source_id, requested)
        if key not in latest or when >= latest[key][0]:
            latest[key] = (when, record, text)
    return {key: (record, text) for key, (_, record, text) in latest.items()}, failures


def compare(
    bundle: dict[str, Any], captures: dict[tuple[str, str], tuple[dict[str, Any], str]]
) -> list[dict[str, Any]]:
    sources = {
        source["id"]: source
        for source in bundle.get("sources", [])
        if isinstance(source, dict) and isinstance(source.get("id"), str)
    }
    results: list[dict[str, Any]] = []
    for claim in bundle.get("claims", []):
        for citation in claim.get("citations", []):
            item: dict[str, Any] = {
                "claim_id": claim.get("id"),
                "source_id": citation.get("source_id"),
                "quote": citation.get("quote"),
            }
            source_id = citation.get("source_id")
            source = sources.get(source_id) if isinstance(source_id, str) else None
            if source is None:
                item["result"] = "unknown_source"
                results.append(item)
                continue
            item["source_id"] = source["id"]
            url = source.get("url")
            capture = captures.get((source["id"], url)) if isinstance(url, str) else None
            if capture is None:
                item["result"] = "no_direct_text_capture"
                results.append(item)
                continue
            record, text = capture
            quote = str(citation.get("quote", ""))
            if quote in text:
                result = "exact_text_match"
            elif normalized(quote) in normalized(text):
                result = "whitespace_normalized_match"
            else:
                result = "manual_review_needed"
            item.update(
                {
                    "result": result,
                    "capture_retrieved_at": record.get("retrieved_at"),
                    "raw_sha256": record.get("raw_sha256"),
                    "extraction_method": record.get("extraction_method"),
                }
            )
            results.append(item)
    return results


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bundle", type=Path)
    parser.add_argument("--manifest", type=Path, required=True)
    args = parser.parse_args(argv)
    bundle = json.loads(args.bundle.read_text(encoding="utf-8"))
    records, read_failures = read_manifest(args.manifest)
    captures, failures = latest_captures(records)
    failures = read_failures + failures
    results = compare(bundle, captures)
    counts: dict[str, int] = {}
    for item in results:
        counts[item["result"]] = counts.get(item["result"], 0) + 1
    report = {
        "original_capture_integrity_ok": not failures,
        "capture_failures": failures,
        "citation_comparison_counts": counts,
        "comparisons": results,
        "limit": LIMIT,
    }
    print(json.dumps(report, ensure_ascii=True, indent=2))
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
