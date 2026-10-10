#!/usr/bin/env python3
"""Compare bundle quotations with available, private direct-HTTP captures.

This optional audit is separate from the bundle integrity gate. A later page
capture can differ from an earlier research snapshot. A match proves textual
presence in locally retained bytes, not the truth of the publisher's assertion.
"""

import argparse
import hashlib
import json
from pathlib import Path


def normalized(text):
    return " ".join(text.split())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bundle", type=Path)
    parser.add_argument("--manifest", type=Path, required=True)
    args = parser.parse_args()
    root = Path(__file__).resolve().parent.parent
    bundle = json.loads(args.bundle.read_text(encoding="utf-8"))
    sources = {source["id"]: source for source in bundle["sources"]}
    records = [json.loads(line) for line in args.manifest.read_text(encoding="utf-8").splitlines() if line.strip()]
    captures = {}
    failures = []
    for record in records:
        if record.get("status") != "captured":
            continue
        raw = root / record["raw_path"]
        if not raw.is_file() or hashlib.sha256(raw.read_bytes()).hexdigest() != record["raw_sha256"]:
            failures.append({"path": record["raw_path"], "problem": "Original bytes missing or hash mismatch"})
            continue
        text_path = record.get("extracted_text_path")
        if not text_path:
            continue
        extracted = root / text_path
        if not extracted.is_file() or hashlib.sha256(extracted.read_bytes()).hexdigest() != record.get("extracted_text_sha256"):
            failures.append({"path": text_path, "problem": "Extracted text missing or hash mismatch"})
            continue
        captures[record["requested_url"]] = (record, extracted.read_text(encoding="utf-8"))

    results = []
    for claim in bundle["claims"]:
        for citation in claim["citations"]:
            source = sources[citation["source_id"]]
            capture = captures.get(source.get("url"))
            item = {"claim_id": claim["id"], "source_id": source["id"], "quote": citation["quote"]}
            if capture:
                record, text = capture
                exact = citation["quote"] in text
                whitespace = normalized(citation["quote"]) in normalized(text)
                item.update({"result": "exact_text_match" if exact else "whitespace_normalized_match" if whitespace else "manual_review_needed", "capture_retrieved_at": record["retrieved_at"], "raw_sha256": record["raw_sha256"], "extraction_method": record["extraction_method"]})
            else:
                item["result"] = "no_direct_text_capture"
            results.append(item)
    counts = {}
    for item in results:
        counts[item["result"]] = counts.get(item["result"], 0) + 1
    print(json.dumps({"original_capture_integrity_ok": not failures, "capture_failures": failures, "citation_comparison_counts": counts, "comparisons": results, "limit": "Comparison with available later captures; neither absence nor presence establishes real-world claim truth."}, ensure_ascii=False, indent=2))
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
