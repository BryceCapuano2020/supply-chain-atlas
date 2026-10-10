"""Warnings: reported with the report, printed by the CLI, and failing only under --strict."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from scv_validator import validate_bundle
from scv_validator.__main__ import main
from scv_validator.report import Findings, make_report
from tests.support import valid_bundle


def unverified(bundle: dict[str, Any]) -> dict[str, Any]:
    bundle["snapshots"][0]["capture_method"] = "web_extraction_unverified"
    return bundle


def test_an_unverified_capture_is_a_warning_and_not_an_error() -> None:
    report = validate_bundle(unverified(valid_bundle()))
    assert report["ok"] is True
    assert report["findings"] == []
    assert [w["code"] for w in report["warnings"]] == ["snapshot_unverified_capture"]
    (warning,) = report["warnings"]
    assert warning["severity"] == "warning"
    assert warning["path"] == "$.snapshots[0].capture_method"


def test_a_verified_capture_has_no_warning() -> None:
    report = validate_bundle(valid_bundle())
    assert report["ok"] is True
    assert report["warnings"] == []


def test_the_suffix_must_be_exactly_unverified() -> None:
    bundle = valid_bundle()
    bundle["snapshots"][0]["capture_method"] = "web_extraction_unverified_later"
    assert validate_bundle(bundle)["warnings"] == []
    bundle["snapshots"][0]["capture_method"] = "unverified_web_extraction"
    assert validate_bundle(bundle)["warnings"] == []


def test_errors_and_warnings_are_kept_apart() -> None:
    bundle = unverified(valid_bundle())
    bundle["claims"][0]["statement"] = ""
    report = validate_bundle(bundle)
    assert report["ok"] is False
    assert report["findings"]
    assert [w["code"] for w in report["warnings"]] == ["snapshot_unverified_capture"]


def test_findings_warn_records_a_warning_severity() -> None:
    findings = Findings()
    findings.warn("example_code", "$.x", "Something to look at.")
    findings.add("other_code", "$.y", "Something broken.")
    report = make_report(findings, checked_claims=0, checked_snapshots=0, bundle_sha256="0" * 64)
    assert report["ok"] is False
    assert report["findings"][0]["severity"] == "error"
    assert report["warnings"] == [
        {
            "code": "example_code",
            "path": "$.x",
            "message": "Something to look at.",
            "severity": "warning",
        }
    ]


def _write(path: Path, value: object) -> Path:
    path.write_text(json.dumps(value), encoding="utf-8")
    return path


def test_cli_prints_warnings_and_exits_zero(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    path = _write(tmp_path / "bundle.json", unverified(valid_bundle()))
    assert main([str(path)]) == 0
    out = capsys.readouterr().out
    assert "ok (" in out and "1 warning)" in out
    assert "  warning snapshot_unverified_capture $.snapshots[0].capture_method:" in out


def test_strict_turns_a_warning_into_a_failure(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    path = _write(tmp_path / "bundle.json", unverified(valid_bundle()))
    assert main(["--strict", str(path)]) == 1
    assert "1 warning)" in capsys.readouterr().out


def test_strict_passes_a_clean_bundle(tmp_path: Path) -> None:
    path = _write(tmp_path / "bundle.json", valid_bundle())
    assert main(["--strict", str(path)]) == 0


def test_strict_does_not_hide_errors(tmp_path: Path) -> None:
    bundle = unverified(valid_bundle())
    bundle["claims"][0]["statement"] = ""
    assert main(["--strict", str(_write(tmp_path / "bundle.json", bundle))]) == 1


def test_json_output_carries_warnings_and_ok_counts_errors_only(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    path = _write(tmp_path / "bundle.json", unverified(valid_bundle()))
    assert main(["--json", str(path)]) == 0
    (report,) = json.loads(capsys.readouterr().out)
    assert report["ok"] is True
    assert report["findings"] == []
    assert [w["code"] for w in report["warnings"]] == ["snapshot_unverified_capture"]


def test_plural_warning_count_in_the_summary(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    bundle = unverified(valid_bundle())
    bundle["snapshots"].append(dict(bundle["snapshots"][0], id="second-snap"))
    assert main([str(_write(tmp_path / "bundle.json", bundle))]) == 0
    assert "2 warnings)" in capsys.readouterr().out
