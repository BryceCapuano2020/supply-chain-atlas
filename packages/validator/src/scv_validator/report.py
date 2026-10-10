"""Finding and report shapes shared by the rules and the CLI."""

from __future__ import annotations

from typing import TypedDict


class Finding(TypedDict):
    code: str
    path: str
    message: str
    severity: str


class Report(TypedDict):
    ok: bool
    findings: list[Finding]
    checked_claims: int
    checked_snapshots: int
    bundle_sha256: str


class Findings:
    """Collects findings in the order the rules discover them."""

    def __init__(self) -> None:
        self._items: list[Finding] = []

    def add(self, code: str, path: str, message: str) -> None:
        self._items.append({"code": code, "path": path, "message": message, "severity": "error"})

    def as_list(self) -> list[Finding]:
        return list(self._items)


def make_report(
    findings: Findings, *, checked_claims: int, checked_snapshots: int, bundle_sha256: str
) -> Report:
    items = findings.as_list()
    return {
        "ok": not items,
        "findings": items,
        "checked_claims": checked_claims,
        "checked_snapshots": checked_snapshots,
        "bundle_sha256": bundle_sha256,
    }
