"""Command line behaviour and exit codes for python -m scv_validator."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from typing import Any

import pytest

from scv_validator.__main__ import main
from tests.support import valid_bundle

REPO_ROOT = Path(__file__).resolve().parents[3]
COMMITTED_BUNDLE = REPO_ROOT / "data" / "products" / "xlab-rs7" / "bundle.json"


def write_json(path: Path, value: object) -> Path:
    path.write_text(json.dumps(value), encoding="utf-8")
    return path


def broken_bundle() -> dict[str, Any]:
    bundle = valid_bundle()
    bundle["snapshots"][0]["content"] += " tampered"
    return bundle


def test_valid_bundle_exits_zero_and_prints_summary(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    path = write_json(tmp_path / "good.json", valid_bundle())
    assert main([str(path)]) == 0
    out = capsys.readouterr().out
    assert f"{path}: ok" in out
    assert "claims=1" in out


def test_findings_exit_one_and_list_each_code(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    path = write_json(tmp_path / "bad.json", broken_bundle())
    assert main([str(path)]) == 1
    out = capsys.readouterr().out
    assert f"{path}: 1 finding\n" in out
    assert "snapshot_hash_mismatch $.snapshots[0].sha256" in out


def test_plural_finding_count(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    bundle = broken_bundle()
    bundle["id"] = "../published"
    path = write_json(tmp_path / "bad.json", bundle)
    assert main([str(path)]) == 1
    assert "2 findings" in capsys.readouterr().out


def test_invalid_json_exits_two(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    path = tmp_path / "broken.json"
    path.write_text('{"id": "one", "id": "two"}', encoding="utf-8")
    assert main([str(path)]) == 2
    assert "could not read a valid UTF-8 JSON bundle" in capsys.readouterr().err


def test_non_standard_number_exits_two(tmp_path: Path) -> None:
    path = tmp_path / "nan.json"
    path.write_text('{"weight": NaN}', encoding="utf-8")
    assert main([str(path)]) == 2


def test_non_utf8_file_exits_two(tmp_path: Path) -> None:
    path = tmp_path / "latin.json"
    path.write_bytes(b'{"id": "caf\xe9"}')
    assert main([str(path)]) == 2


def test_missing_file_exits_two(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert main([str(tmp_path / "absent.json")]) == 2
    assert "could not read" in capsys.readouterr().err


def test_unreadable_beats_findings_when_mixed(tmp_path: Path) -> None:
    bad = write_json(tmp_path / "bad.json", broken_bundle())
    missing = tmp_path / "absent.json"
    assert main([str(bad), str(missing)]) == 2


def test_findings_beat_success_when_mixed(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    good = write_json(tmp_path / "good.json", valid_bundle())
    bad = write_json(tmp_path / "bad.json", broken_bundle())
    assert main([str(good), str(bad)]) == 1
    out = capsys.readouterr().out
    assert f"{good}: ok" in out
    assert f"{bad}: 1 finding" in out


def test_all_good_files_exit_zero(tmp_path: Path) -> None:
    first = write_json(tmp_path / "a.json", valid_bundle())
    second = write_json(tmp_path / "b.json", valid_bundle())
    assert main([str(first), str(second)]) == 0


def test_no_arguments_is_a_usage_error(capsys: pytest.CaptureFixture[str]) -> None:
    with pytest.raises(SystemExit) as exc:
        main([])
    assert exc.value.code == 2
    assert "BUNDLE.json" in capsys.readouterr().err


def test_python_dash_m_passes_the_committed_bundle() -> None:
    result = subprocess.run(
        [sys.executable, "-m", "scv_validator", str(COMMITTED_BUNDLE)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    assert ": ok" in result.stdout


def test_python_dash_m_fails_a_tampered_bundle(tmp_path: Path) -> None:
    path = write_json(tmp_path / "bad.json", broken_bundle())
    result = subprocess.run(
        [sys.executable, "-m", "scv_validator", str(path)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 1
    assert "snapshot_hash_mismatch" in result.stdout
