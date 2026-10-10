"""Command line gate: python -m scv_validator BUNDLE.json [MORE.json ...].

Exit status: 0 when every bundle passes, 1 when any bundle has findings, 2 when any file
cannot be read or is not valid JSON (checked after the remaining files).
"""

from __future__ import annotations

import argparse
import sys
from collections.abc import Sequence
from pathlib import Path

from scv_validator.jsonio import strict_json_loads
from scv_validator.report import Report
from scv_validator.validate import validate_bundle

EXIT_OK = 0
EXIT_FINDINGS = 1
EXIT_UNREADABLE = 2


def _summary(path: Path, report: Report) -> str:
    if report["ok"]:
        return (
            f"{path}: ok (claims={report['checked_claims']}, "
            f"snapshots={report['checked_snapshots']}, sha256={report['bundle_sha256']})"
        )
    count = len(report["findings"])
    lines = [f"{path}: {count} finding{'s' if count != 1 else ''}"]
    lines.extend(
        f"  {finding['code']} {finding['path']}: {finding['message']}"
        for finding in report["findings"]
    )
    return "\n".join(lines)


def _check_file(path: Path) -> int:
    try:
        bundle = strict_json_loads(path.read_bytes().decode("utf-8"))
    except (OSError, ValueError, RecursionError) as exc:
        print(f"{path}: could not read a valid UTF-8 JSON bundle: {exc}", file=sys.stderr)
        return EXIT_UNREADABLE
    report = validate_bundle(bundle)
    print(_summary(path, report))
    return EXIT_OK if report["ok"] else EXIT_FINDINGS


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m scv_validator",
        description="Check Supply Chain Atlas product bundles against the integrity gate.",
    )
    parser.add_argument("bundles", nargs="+", type=Path, metavar="BUNDLE.json")
    args = parser.parse_args(argv)
    statuses = [_check_file(path) for path in args.bundles]
    return max(statuses)


if __name__ == "__main__":
    raise SystemExit(main())
