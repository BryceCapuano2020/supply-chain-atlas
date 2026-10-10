"""scripts/illustrations/xlab_rs7.py --check: the generated files must match what is committed."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from tests.support import load_script

generator = load_script("illustrations/xlab_rs7")


@pytest.fixture
def committed(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> dict[str, Path]:
    """Copies of the three committed files, written from the generator, wired in as the targets."""
    svg, findings_text, _ = generator.render()
    svg_path = tmp_path / "illustration.svg"
    json_path = tmp_path / "illustration.json"
    bundle_path = tmp_path / "bundle.json"
    svg_path.write_text(svg, encoding="utf-8")
    json_path.write_text(findings_text, encoding="utf-8")
    findings = json.loads(findings_text)
    nodes: list[dict[str, Any]] = [{"id": "bike", "hotspot": {"x": 1, "y": 2}}]
    for node_id, spot in findings["hotspots"].items():
        nodes.append({"id": node_id, "hotspot": spot})
    bundle = {
        "illustration": {
            "asset": findings["asset"],
            "view_box": findings["view_box"],
            "parts": findings["parts"],
        },
        "nodes": nodes,
    }
    bundle_path.write_text(json.dumps(bundle), encoding="utf-8")
    monkeypatch.setattr(generator, "SVG_OUT", svg_path)
    monkeypatch.setattr(generator, "JSON_OUT", json_path)
    monkeypatch.setattr(generator, "BUNDLE_OUT", bundle_path)
    return {"svg": svg_path, "json": json_path, "bundle": bundle_path}


def test_check_passes_when_every_committed_file_matches(
    committed: dict[str, Path], capsys: pytest.CaptureFixture[str]
) -> None:
    assert generator.main(["--check"]) == 0
    assert "illustration check ok: 20 groups" in capsys.readouterr().out


def test_check_fails_when_the_svg_is_edited(
    committed: dict[str, Path], capsys: pytest.CaptureFixture[str]
) -> None:
    committed["svg"].write_text("<svg/>", encoding="utf-8")
    assert generator.main(["--check"]) == 1
    assert "illustration.svg differs from the generator" in capsys.readouterr().err


def test_check_fails_when_the_findings_json_is_edited(
    committed: dict[str, Path], capsys: pytest.CaptureFixture[str]
) -> None:
    committed["json"].write_text("{}", encoding="utf-8")
    assert generator.main(["--check"]) == 1
    assert "illustration.json differs from the generator" in capsys.readouterr().err


def test_check_fails_when_the_bundle_illustration_block_differs(
    committed: dict[str, Path], capsys: pytest.CaptureFixture[str]
) -> None:
    bundle = json.loads(committed["bundle"].read_text(encoding="utf-8"))
    bundle["illustration"]["parts"] = []
    committed["bundle"].write_text(json.dumps(bundle), encoding="utf-8")
    assert generator.main(["--check"]) == 1
    assert "illustration block differs" in capsys.readouterr().err


def test_check_fails_when_a_generated_hotspot_is_not_in_the_bundle(
    committed: dict[str, Path], capsys: pytest.CaptureFixture[str]
) -> None:
    bundle = json.loads(committed["bundle"].read_text(encoding="utf-8"))
    bundle["nodes"] = [{"id": "bike", "hotspot": {"x": 1, "y": 2}}]
    committed["bundle"].write_text(json.dumps(bundle), encoding="utf-8")
    assert generator.main(["--check"]) == 1
    assert "node hotspots differ" in capsys.readouterr().err


def test_check_fails_when_the_bundle_is_missing(
    committed: dict[str, Path], capsys: pytest.CaptureFixture[str]
) -> None:
    committed["bundle"].unlink()
    assert generator.main(["--check"]) == 1
    assert "is missing" in capsys.readouterr().err


def test_check_writes_nothing(committed: dict[str, Path]) -> None:
    before = {key: path.read_bytes() for key, path in committed.items()}
    committed["svg"].write_text("<svg/>", encoding="utf-8")
    generator.main(["--check"])
    assert committed["svg"].read_text(encoding="utf-8") == "<svg/>"
    assert committed["json"].read_bytes() == before["json"]
