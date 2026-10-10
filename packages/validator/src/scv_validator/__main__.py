"""Command line gate: python -m scv_validator [--json] [--strict] BUNDLE.json [MORE.json ...].

Exit status: 0 when every bundle passes, 1 when any bundle has findings (errors, or warnings
under --strict), 2 when any file cannot be read or is not valid JSON (checked after the remaining
files). Warnings are printed but do not fail the gate unless --strict is given. With --json, stdout
is a JSON list with one object per readable file: {path, ok, findings, warnings, checked_claims,
checked_snapshots, bundle_sha256}. ``ok`` reports errors only; the exit status is what --strict
changes. Unreadable files are reported on stderr only.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import Any, TextIO

from scv_validator.jsonio import strict_json_loads
from scv_validator.report import Report
from scv_validator.validate import validate_bundle

EXIT_OK = 0
EXIT_FINDINGS = 1
EXIT_UNREADABLE = 2


def _printable(text: str, stream: TextIO) -> str:
    """Text that the stream can encode. Characters it cannot show become backslash escapes."""
    encoding = getattr(stream, "encoding", None) or "utf-8"
    return text.encode(encoding, errors="backslashreplace").decode(encoding)


def _summary(path: Path, report: Report) -> str:
    stats = (
        f"claims={report['checked_claims']}, snapshots={report['checked_snapshots']}, "
        f"sha256={report['bundle_sha256']}"
    )
    warnings = report["warnings"]
    notes = f", {len(warnings)} warning{'s' if len(warnings) != 1 else ''}" if warnings else ""
    if report["ok"]:
        lines = [f"{path}: ok ({stats}{notes})"]
    else:
        count = len(report["findings"])
        lines = [f"{path}: {count} finding{'s' if count != 1 else ''} ({stats}{notes})"]
        lines.extend(
            f"  {finding['code']} {finding['path']}: {finding['message']}"
            for finding in report["findings"]
        )
    lines.extend(
        f"  warning {finding['code']} {finding['path']}: {finding['message']}"
        for finding in warnings
    )
    return "\n".join(lines)


def _check_file(path: Path, strict: bool) -> tuple[int, Report | None]:
    try:
        bundle = strict_json_loads(path.read_bytes().decode("utf-8"))
    except (OSError, ValueError, RecursionError) as exc:
        message = f"{path}: could not read a valid UTF-8 JSON bundle: {exc}"
        print(_printable(message, sys.stderr), file=sys.stderr)
        return EXIT_UNREADABLE, None
    report = validate_bundle(bundle)
    failed = not report["ok"] or (strict and bool(report["warnings"]))
    return (EXIT_FINDINGS if failed else EXIT_OK), report


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m scv_validator",
        description="Check Supply Chain Atlas product bundles against the integrity gate.",
    )
    parser.add_argument("bundles", nargs="+", type=Path, metavar="BUNDLE.json")
    parser.add_argument(
        "--json",
        action="store_true",
        help="print the full report of each readable bundle as a JSON list on stdout",
    )
    parser.add_argument(
        "--strict",
        action="store_true",
        help="treat warnings as failures",
    )
    args = parser.parse_args(argv)
    statuses: list[int] = []
    reports: list[dict[str, Any]] = []
    for path in args.bundles:
        status, report = _check_file(path, args.strict)
        statuses.append(status)
        if report is None:
            continue
        if args.json:
            reports.append({"path": str(path), **report})
        else:
            print(_printable(_summary(path, report), sys.stdout))
    if args.json:
        print(json.dumps(reports, ensure_ascii=True, indent=2))
    return max(statuses)


if __name__ == "__main__":
    raise SystemExit(main())
