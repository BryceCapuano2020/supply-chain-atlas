"""Validate, save as a private draft, and explicitly publish one local bundle."""

from __future__ import annotations

import hashlib
import json
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

from .integrity import strict_json_loads, validate_bundle
from .storage import BundleStore


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def main(argv: list[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if len(args) != 1 or args[0] in ("-h", "--help"):
        print("Usage: python3 -m backend.publish BUNDLE.json", file=sys.stderr)
        return 2 if args and args[0] not in ("-h", "--help") else 0

    source_path = Path(args[0])
    try:
        raw_bytes = source_path.read_bytes()
        raw = raw_bytes.decode("utf-8")
        bundle = strict_json_loads(raw)
    except (OSError, UnicodeDecodeError, json.JSONDecodeError, ValueError) as exc:
        print(json.dumps({"ok": False, "error": f"Could not read UTF-8 JSON bundle: {exc}"}), file=sys.stderr)
        return 1

    report = validate_bundle(bundle)
    if not report["ok"]:
        print(json.dumps(report, ensure_ascii=False, indent=2), file=sys.stderr)
        return 1

    # This command is an explicit local publish action. Server startup never reads
    # seed files or changes the published table. Preserve the source's JSON text
    # exactly through SQLite and the public product route.
    store = BundleStore()
    draft_id = uuid.uuid4().hex
    store.add_draft(draft_id, bundle, raw, report, _now())

    # Revalidate the persisted draft immediately before publishing, matching the
    # server's publish route behavior.
    persisted = store.get_draft(draft_id)
    if persisted is None:
        print(json.dumps({"ok": False, "error": "Draft disappeared before publish."}), file=sys.stderr)
        return 1
    persisted_raw, _ = persisted
    try:
        persisted_bundle = strict_json_loads(persisted_raw)
    except (json.JSONDecodeError, ValueError) as exc:
        print(json.dumps({"ok": False, "error": f"Persisted draft is invalid: {exc}"}), file=sys.stderr)
        return 1
    persisted_report = validate_bundle(persisted_bundle)
    if not persisted_report["ok"]:
        print(json.dumps(persisted_report, ensure_ascii=False, indent=2), file=sys.stderr)
        return 1
    product_id = store.publish(draft_id, persisted_raw, persisted_report, _now())
    if product_id is None:
        print(json.dumps({"ok": False, "error": "Draft disappeared during publish."}), file=sys.stderr)
        return 1

    result = {
        "ok": True,
        "product_id": product_id,
        "draft_id": draft_id,
        "integrity": persisted_report,
        "raw_sha256": hashlib.sha256(raw_bytes).hexdigest(),
    }
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
