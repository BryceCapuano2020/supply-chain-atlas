#!/usr/bin/env python3
"""Fail the weekly revalidation on new problems only, and on acknowledgements that ran out.

Stdlib only. Three subcommands:

  warnings REPORT  REPORT is the JSON of `python -m scv_validator --json` over every bundle and
                   fixture. Each gate warning must be acknowledged in its item's
                   research/<id>/verification.json, under `acknowledged_warnings`, matched by code
                   and snapshot id. An acknowledgement past its review_by date fails too.
  links REPORT     REPORT is lychee's JSON. Each URL that failed must be acknowledged under
                   `acknowledged_links` in some research/<id>/verification.json, within its date.
  changelog        Each revised item's research/<id>/CHANGELOG.md has a dated entry on or after the
                   day of its bundle's revised_at.

An acknowledgement is {code, snapshot_id, reason, acknowledged, review_by} for a warning, and
{url, reason, acknowledged, review_by} for a link. Dates are ISO days. review_by falls after
acknowledged, and at most MAX_REVIEW_DAYS later, so each one comes back for a second look.

Exit status: 0 when nothing new fails, 1 when a finding fails, 2 when an input cannot be read.
An acknowledgement that matches nothing any more prints a notice and does not fail.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import sys
from collections.abc import Iterable
from pathlib import Path
from typing import Any, NamedTuple

REPO_ROOT = Path(__file__).resolve().parent.parent
MAX_REVIEW_DAYS = 180
WARNING_PATH_RE = re.compile(r"^\$\.snapshots\[(\d+)\]")
HEADING_DATE_RE = re.compile(r"^## \[?(\d{4}-\d{2}-\d{2})\]?(?:\s|$)", re.MULTILINE)
LINK_MAPS = ("error_map", "fail_map", "timeout_map", "unknown_map")


class CheckError(Exception):
    """An input is malformed. The message names the file and the entry."""


class Acknowledgement(NamedTuple):
    reason: str
    acknowledged: dt.date
    review_by: dt.date


class GateWarning(NamedTuple):
    item: str
    code: str
    snapshot_id: str | None
    message: str


def parse_date(value: object, where: str) -> dt.date:
    if not isinstance(value, str):
        raise CheckError(f"{where}: a date must be an ISO day, such as 2026-10-10")
    try:
        return dt.date.fromisoformat(value)
    except ValueError as exc:
        raise CheckError(f"{where}: {value!r} is not an ISO day") from exc


def read_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise CheckError(f"cannot read {path}: {exc}") from exc


def acknowledgements(
    document: Any, field: str, key_fields: tuple[str, ...], origin: str
) -> dict[tuple[str, ...], Acknowledgement]:
    """The acknowledgements in one verification document, keyed by their key fields."""
    if not isinstance(document, dict):
        raise CheckError(f"{origin}: must be a JSON object")
    entries = document.get(field, [])
    if not isinstance(entries, list):
        raise CheckError(f"{origin}: {field} must be a list")
    out: dict[tuple[str, ...], Acknowledgement] = {}
    for index, entry in enumerate(entries):
        where = f"{origin} {field}[{index}]"
        if not isinstance(entry, dict):
            raise CheckError(f"{where}: must be an object")
        key: list[str] = []
        for name in key_fields:
            value = entry.get(name)
            if not isinstance(value, str) or not value.strip():
                raise CheckError(f"{where}: {name} must be a non-empty string")
            key.append(value)
        reason = entry.get("reason")
        if not isinstance(reason, str) or not re.search(r"[A-Za-z]", reason):
            raise CheckError(f"{where}: reason must say why, in words")
        acknowledged = parse_date(entry.get("acknowledged"), f"{where} acknowledged")
        review_by = parse_date(entry.get("review_by"), f"{where} review_by")
        span = (review_by - acknowledged).days
        if span < 1 or span > MAX_REVIEW_DAYS:
            raise CheckError(
                f"{where}: review_by must be 1 to {MAX_REVIEW_DAYS} days after "
                f"acknowledged, not {span}"
            )
        tuple_key = tuple(key)
        if tuple_key in out:
            raise CheckError(f"{where}: duplicate acknowledgement for {' '.join(tuple_key)}")
        out[tuple_key] = Acknowledgement(reason, acknowledged, review_by)
    return out


def verification_path(root: Path, item: str) -> Path:
    return root / "research" / item / "verification.json"


def item_of(bundle_path: str) -> str:
    return Path(bundle_path).parent.name


def snapshot_id_of(root: Path, bundle_path: str, path: str) -> str | None:
    match = WARNING_PATH_RE.match(path)
    if match is None:
        return None
    bundle = read_json(root / bundle_path)
    snapshots = bundle.get("snapshots") if isinstance(bundle, dict) else None
    index = int(match.group(1))
    if not isinstance(snapshots, list) or index >= len(snapshots):
        return None
    snapshot = snapshots[index]
    value = snapshot.get("id") if isinstance(snapshot, dict) else None
    return value if isinstance(value, str) else None


def gate_warnings(report: Any, root: Path) -> list[GateWarning]:
    if not isinstance(report, list):
        raise CheckError("the gate report must be the JSON list from scv_validator --json")
    found: list[GateWarning] = []
    for entry in report:
        if not isinstance(entry, dict) or not isinstance(entry.get("path"), str):
            raise CheckError("the gate report has an entry without a path")
        bundle_path = entry["path"]
        for warning in entry.get("warnings", []):
            path = str(warning.get("path", ""))
            found.append(
                GateWarning(
                    item=item_of(bundle_path),
                    code=str(warning.get("code", "")),
                    snapshot_id=snapshot_id_of(root, bundle_path, path),
                    message=f"{bundle_path} {path}",
                )
            )
    return found


def item_acknowledgements(
    root: Path, item: str, field: str, key_fields: tuple[str, ...]
) -> dict[tuple[str, ...], Acknowledgement]:
    """The acknowledgements of one item's verification file; none when the file is absent."""
    path = verification_path(root, item)
    if not path.is_file():
        return {}
    return acknowledgements(read_json(path), field, key_fields, str(path.relative_to(root)))


def warnings_command(report_path: Path, root: Path, today: dt.date) -> int:
    warnings = gate_warnings(read_json(report_path), root)
    acked: dict[str, dict[tuple[str, ...], Acknowledgement]] = {}
    failures = 0
    used: set[tuple[str, str, str]] = set()
    for warning in warnings:
        if warning.item not in acked:
            acked[warning.item] = item_acknowledgements(
                root, warning.item, "acknowledged_warnings", ("code", "snapshot_id")
            )
        key = (warning.code, warning.snapshot_id or "")
        ack = acked[warning.item].get(key)
        if ack is None:
            failures += 1
            print(
                f"NEW warning, not acknowledged: {warning.code} {warning.message}", file=sys.stderr
            )
            continue
        used.add((warning.item, *key))
        if today > ack.review_by:
            failures += 1
            print(
                f"EXPIRED: {warning.code} on {warning.snapshot_id} was due for review on "
                f"{ack.review_by.isoformat()}: {warning.message}",
                file=sys.stderr,
            )
            continue
        print(
            f"acknowledged until {ack.review_by.isoformat()}: {warning.code} "
            f"{warning.snapshot_id} ({warning.item})"
        )
    for path in sorted((root / "research").glob("*/verification.json")):
        item = path.parent.name
        entries = item_acknowledgements(
            root, item, "acknowledged_warnings", ("code", "snapshot_id")
        )
        for code, snapshot_id in entries:
            if (item, code, snapshot_id) not in used:
                print(
                    "notice: acknowledgement no longer matches a warning, remove it: "
                    f"{item} {code} {snapshot_id}"
                )
    if failures:
        print(f"revalidate: {failures} warning(s) are new or expired", file=sys.stderr)
        return 1
    print(f"revalidate: {len(warnings)} warning(s), all acknowledged and within their review dates")
    return 0


def failed_urls(report: Any) -> list[str]:
    if not isinstance(report, dict):
        raise CheckError("the link report must be lychee's JSON object")
    urls: list[str] = []
    for name in LINK_MAPS:
        mapping = report.get(name)
        if mapping is None:
            continue
        if not isinstance(mapping, dict):
            raise CheckError(f"the link report's {name} must be an object")
        for entries in mapping.values():
            for entry in entries if isinstance(entries, list) else []:
                if isinstance(entry, dict) and isinstance(entry.get("url"), str):
                    urls.append(entry["url"])
    return sorted(set(urls))


def links_command(report_path: Path, root: Path, today: dt.date) -> int:
    urls = failed_urls(read_json(report_path))
    acked: dict[str, Acknowledgement] = {}
    for path in sorted((root / "research").glob("*/verification.json")):
        entries = acknowledgements(
            read_json(path), "acknowledged_links", ("url",), str(path.relative_to(root))
        )
        for (url,), entry in entries.items():
            acked[url] = entry
    failures = 0
    for url in urls:
        ack = acked.get(url)
        if ack is None:
            failures += 1
            print(f"NEW broken link, not acknowledged: {url}", file=sys.stderr)
        elif today > ack.review_by:
            failures += 1
            print(
                f"EXPIRED: broken link {url} was due for review on {ack.review_by.isoformat()}",
                file=sys.stderr,
            )
        else:
            print(f"acknowledged until {ack.review_by.isoformat()}: {url}")
    for url in sorted(set(acked) - set(urls)):
        print(f"notice: acknowledged link now answers, remove it: {url}")
    if failures:
        print(f"revalidate: {failures} link(s) are new or expired", file=sys.stderr)
        return 1
    print(f"revalidate: {len(urls)} failed link(s), all acknowledged and within their review dates")
    return 0


def newest_heading(text: str) -> dt.date | None:
    dates = [dt.date.fromisoformat(match) for match in HEADING_DATE_RE.findall(text)]
    return max(dates) if dates else None


def bundles(root: Path) -> Iterable[Path]:
    return sorted((root / "data" / "products").glob("*/bundle.json"))


def changelog_command(root: Path) -> int:
    failures = 0
    for bundle_path in bundles(root):
        item = bundle_path.parent.name
        bundle = read_json(bundle_path)
        revised = bundle.get("revised_at") if isinstance(bundle, dict) else None
        if not isinstance(revised, str):
            print(f"notice: {item} has no revised_at (schema 2.0), nothing to check")
            continue
        revised_day = parse_date(revised[:10], f"{bundle_path} revised_at")
        changelog = root / "research" / item / "CHANGELOG.md"
        if not changelog.is_file():
            failures += 1
            print(
                f"{item}: research/{item}/CHANGELOG.md is missing, though the study was "
                f"revised {revised_day}",
                file=sys.stderr,
            )
            continue
        newest = newest_heading(changelog.read_text(encoding="utf-8"))
        if newest is None:
            failures += 1
            print(f"{item}: research/{item}/CHANGELOG.md has no dated heading", file=sys.stderr)
        elif revised_day > newest:
            failures += 1
            print(
                f"{item}: revised_at is {revised_day}, but the newest entry in "
                f"research/{item}/CHANGELOG.md is {newest}",
                file=sys.stderr,
            )
        else:
            print(f"{item}: changelog entry {newest} covers revised_at {revised_day}")
    if failures:
        print(f"changelog: {failures} item(s) need an entry", file=sys.stderr)
        return 1
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else "")
    parser.add_argument("--root", type=Path, default=REPO_ROOT, help="repository root")
    parser.add_argument("--today", help="the date to judge review dates against (ISO day)")
    sub = parser.add_subparsers(dest="command", required=True)
    warn = sub.add_parser("warnings", help="compare the gate's warnings with the acknowledged list")
    warn.add_argument("report", type=Path)
    link = sub.add_parser("links", help="compare the failed links with the acknowledged list")
    link.add_argument("report", type=Path)
    sub.add_parser("changelog", help="check each revised item has a changelog entry")
    args = parser.parse_args(argv)
    try:
        today = parse_date(args.today, "--today") if args.today else dt.date.today()
        root = args.root.resolve()
        if args.command == "warnings":
            return warnings_command(args.report, root, today)
        if args.command == "links":
            return links_command(args.report, root, today)
        return changelog_command(root)
    except CheckError as exc:
        print(f"check_acknowledged: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
