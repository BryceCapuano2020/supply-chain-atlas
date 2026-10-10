"""scripts/check_acknowledged.py: the weekly revalidation fails on new problems, not on known ones.

Each test builds a small repository in a temporary directory with one fictional item, its gate
report, its link report and its changelog, and calls the script's main() on it. The last test runs
the changelog check on the real repository.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from tests.support import load_script

check = load_script("check_acknowledged")

REPO = Path(__file__).resolve().parents[3]
BUNDLE = "data/products/demo/bundle.json"
ACK = {
    "code": "snapshot_unverified_capture",
    "snapshot_id": "page-a",
    "reason": "The page could not be re-read on the day, so the quote is not re-checked.",
    "acknowledged": "2026-10-10",
    "review_by": "2027-01-08",
}


def write(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if isinstance(data, str):
        path.write_text(data, encoding="utf-8")
    else:
        path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def make_root(
    tmp_path: Path,
    *,
    snapshots: tuple[str, ...] = ("page-a", "page-b"),
    acks: list[dict[str, Any]] | None = None,
    link_acks: list[dict[str, Any]] | None = None,
    changelog: str | None = None,
    revised_at: str | None = "2026-10-10T17:07:43Z",
) -> Path:
    bundle: dict[str, Any] = {"snapshots": [{"id": sid} for sid in snapshots]}
    if revised_at is not None:
        bundle["revised_at"] = revised_at
    write(tmp_path / BUNDLE, bundle)
    verification: dict[str, Any] = {"sources": []}
    if acks is not None:
        verification["acknowledged_warnings"] = acks
    if link_acks is not None:
        verification["acknowledged_links"] = link_acks
    write(tmp_path / "research/demo/verification.json", verification)
    if changelog is not None:
        write(tmp_path / "research/demo/CHANGELOG.md", changelog)
    return tmp_path


def gate_report(*warnings: int) -> list[dict[str, Any]]:
    """The JSON of scv_validator --json for the demo bundle. Each warning names a snapshot index."""
    return [
        {
            "path": BUNDLE,
            "ok": True,
            "findings": [],
            "warnings": [
                {
                    "code": "snapshot_unverified_capture",
                    "path": f"$.snapshots[{index}].capture_method",
                    "message": "unverified",
                    "severity": "warning",
                }
                for index in warnings
            ],
        }
    ]


def run_warnings(root: Path, report: list[dict[str, Any]], today: str) -> int:
    report_path = root / "gate.json"
    write(report_path, report)
    return int(check.main(["--root", str(root), "--today", today, "warnings", str(report_path)]))


def test_an_acknowledged_warning_passes_before_its_review_date(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = make_root(tmp_path, acks=[ACK])
    assert run_warnings(root, gate_report(0), "2026-10-10") == 0
    assert "acknowledged until 2027-01-08" in capsys.readouterr().out


def test_a_review_date_that_has_passed_fails(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = make_root(tmp_path, acks=[ACK])
    assert run_warnings(root, gate_report(0), "2027-01-08") == 0
    assert run_warnings(root, gate_report(0), "2027-01-09") == 1
    assert "EXPIRED" in capsys.readouterr().err


def test_a_warning_that_is_not_acknowledged_fails(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = make_root(tmp_path, acks=[ACK])
    assert run_warnings(root, gate_report(0, 1), "2026-10-10") == 1
    err = capsys.readouterr().err
    assert "NEW warning, not acknowledged" in err and "page-b" not in err
    assert "$.snapshots[1].capture_method" in err


def test_a_sixth_warning_fails_when_five_are_acknowledged(tmp_path: Path) -> None:
    acks = [dict(ACK, snapshot_id=f"page-{n}") for n in range(5)]
    root = make_root(tmp_path, snapshots=tuple(f"page-{n}" for n in range(6)), acks=acks)
    assert run_warnings(root, gate_report(0, 1, 2, 3, 4), "2026-10-10") == 0
    assert run_warnings(root, gate_report(0, 1, 2, 3, 4, 5), "2026-10-10") == 1


def test_an_acknowledgement_for_another_code_does_not_cover_a_warning(tmp_path: Path) -> None:
    root = make_root(tmp_path, acks=[dict(ACK, code="some_other_warning")])
    assert run_warnings(root, gate_report(0), "2026-10-10") == 1


def test_a_warning_on_a_different_snapshot_is_not_covered(tmp_path: Path) -> None:
    root = make_root(tmp_path, acks=[dict(ACK, snapshot_id="page-b")])
    assert run_warnings(root, gate_report(0), "2026-10-10") == 1


def test_an_acknowledgement_that_matches_nothing_is_a_notice_not_a_failure(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = make_root(tmp_path, acks=[ACK])
    assert run_warnings(root, gate_report(), "2026-10-10") == 0
    assert "notice: acknowledgement no longer matches a warning" in capsys.readouterr().out


def test_a_clean_report_with_no_acknowledgements_passes(tmp_path: Path) -> None:
    root = make_root(tmp_path)
    assert run_warnings(root, gate_report(), "2026-10-10") == 0


def test_a_warning_with_no_verification_file_fails(tmp_path: Path) -> None:
    root = make_root(tmp_path)
    (root / "research/demo/verification.json").unlink()
    assert run_warnings(root, gate_report(0), "2026-10-10") == 1


def test_a_warning_path_that_names_no_snapshot_cannot_be_acknowledged(tmp_path: Path) -> None:
    root = make_root(tmp_path, acks=[ACK])
    report = gate_report()
    report[0]["warnings"] = [
        {
            "code": "snapshot_unverified_capture",
            "path": "$.claims[3]",
            "message": "x",
            "severity": "warning",
        }
    ]
    assert run_warnings(root, report, "2026-10-10") == 1


MALFORMED = [
    {k: v for k, v in ACK.items() if k != "reason"},
    {k: v for k, v in ACK.items() if k != "acknowledged"},
    dict(ACK, reason="   "),
    dict(ACK, reason="12345"),
    dict(ACK, review_by="2027-02-30"),
    dict(ACK, acknowledged="10 October 2026"),
    dict(ACK, review_by="2026-10-10"),
    dict(ACK, review_by="2028-10-10"),
    dict(ACK, snapshot_id=""),
]


@pytest.mark.parametrize("entry", MALFORMED, ids=range(len(MALFORMED)))
def test_a_malformed_acknowledgement_is_an_input_error(
    tmp_path: Path, entry: dict[str, Any]
) -> None:
    root = make_root(tmp_path, acks=[entry])
    assert run_warnings(root, gate_report(0), "2026-10-10") == 2


def test_a_duplicate_acknowledgement_is_an_input_error(tmp_path: Path) -> None:
    root = make_root(tmp_path, acks=[ACK, dict(ACK)])
    assert run_warnings(root, gate_report(0), "2026-10-10") == 2


def test_an_unreadable_report_is_an_input_error(tmp_path: Path) -> None:
    root = make_root(tmp_path, acks=[ACK])
    (root / "gate.json").write_text("not json", encoding="utf-8")
    assert check.main(["--root", str(root), "warnings", str(root / "gate.json")]) == 2


def test_a_report_that_is_not_the_gate_list_is_an_input_error(tmp_path: Path) -> None:
    root = make_root(tmp_path, acks=[ACK])
    assert run_warnings(root, {"not": "a list"}, "2026-10-10") == 2  # type: ignore[arg-type]


def test_an_invalid_today_is_an_input_error(tmp_path: Path) -> None:
    root = make_root(tmp_path, acks=[ACK])
    assert run_warnings(root, gate_report(0), "tomorrow") == 2


def lychee(*urls: str, key: str = "error_map") -> dict[str, Any]:
    return {"total": 9, key: {"links.txt": [{"url": url, "status": {"code": 403}} for url in urls]}}


def run_links(root: Path, report: dict[str, Any], today: str) -> int:
    report_path = root / "lychee.json"
    write(report_path, report)
    return int(check.main(["--root", str(root), "--today", today, "links", str(report_path)]))


LINK_ACK = {
    "url": "https://blocked.example/page",
    "reason": "A scripted request was refused with HTTP 403 on the day.",
    "acknowledged": "2026-10-10",
    "review_by": "2027-01-08",
}


def test_an_acknowledged_broken_link_passes(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = make_root(tmp_path, link_acks=[LINK_ACK])
    assert run_links(root, lychee("https://blocked.example/page"), "2026-10-10") == 0
    assert "acknowledged until" in capsys.readouterr().out


def test_a_new_broken_link_fails(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root = make_root(tmp_path, link_acks=[LINK_ACK])
    assert (
        run_links(
            root, lychee("https://blocked.example/page", "https://new.example/"), "2026-10-10"
        )
        == 1
    )
    assert "NEW broken link, not acknowledged: https://new.example/" in capsys.readouterr().err


def test_a_broken_link_past_its_review_date_fails(tmp_path: Path) -> None:
    root = make_root(tmp_path, link_acks=[LINK_ACK])
    assert run_links(root, lychee("https://blocked.example/page"), "2027-02-01") == 1


def test_fail_map_and_timeout_map_are_read_as_failures(tmp_path: Path) -> None:
    root = make_root(tmp_path)
    assert run_links(root, lychee("https://slow.example/", key="timeout_map"), "2026-10-10") == 1
    assert run_links(root, lychee("https://bad.example/", key="fail_map"), "2026-10-10") == 1


def test_a_link_report_with_no_failures_passes(tmp_path: Path) -> None:
    root = make_root(tmp_path, link_acks=[LINK_ACK])
    assert run_links(root, {"total": 3, "error_map": {}}, "2026-10-10") == 0


def test_an_acknowledged_link_that_now_answers_is_a_notice(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = make_root(tmp_path, link_acks=[LINK_ACK])
    assert run_links(root, {"total": 3, "error_map": {}}, "2026-10-10") == 0
    assert "acknowledged link now answers" in capsys.readouterr().out


def test_a_link_report_that_is_not_an_object_is_an_input_error(tmp_path: Path) -> None:
    root = make_root(tmp_path)
    assert run_links(root, [1, 2], "2026-10-10") == 2  # type: ignore[arg-type]


def test_a_link_report_with_a_malformed_map_is_an_input_error(tmp_path: Path) -> None:
    root = make_root(tmp_path)
    assert run_links(root, {"error_map": ["not", "a", "map"]}, "2026-10-10") == 2


CHANGELOG = "# Changelog\n\n## 2026-10-10\n\n- Revised.\n\n## 2026-09-01\n\n- Earlier.\n"


def run_changelog(root: Path) -> int:
    return int(check.main(["--root", str(root), "changelog"]))


def test_a_changelog_entry_on_the_revision_day_passes(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = make_root(tmp_path, changelog=CHANGELOG)
    assert run_changelog(root) == 0
    assert "changelog entry 2026-10-10 covers revised_at 2026-10-10" in capsys.readouterr().out


def test_a_revision_after_the_newest_entry_fails(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = make_root(tmp_path, changelog=CHANGELOG, revised_at="2026-10-12T09:00:00Z")
    assert run_changelog(root) == 1
    assert "revised_at is 2026-10-12, but the newest entry" in capsys.readouterr().err


def test_a_missing_changelog_fails(tmp_path: Path) -> None:
    root = make_root(tmp_path)
    assert run_changelog(root) == 1


def test_a_changelog_without_a_dated_heading_fails(tmp_path: Path) -> None:
    root = make_root(tmp_path, changelog="# Changelog\n\n## Unreleased\n\n- Nothing dated.\n")
    assert run_changelog(root) == 1


def test_a_schema_2_0_bundle_without_revised_at_is_only_a_notice(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = make_root(tmp_path, revised_at=None)
    assert run_changelog(root) == 0
    assert "has no revised_at" in capsys.readouterr().out


def test_a_bracketed_heading_date_is_read() -> None:
    newest = check.newest_heading("## [2026-10-10] - title\n")
    assert newest is not None and newest.isoformat() == "2026-10-10"


def test_the_repository_changelog_covers_its_latest_revision() -> None:
    assert check.main(["--root", str(REPO), "changelog"]) == 0
