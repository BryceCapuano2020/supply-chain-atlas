"""docs/CONTRACT.md stays in step with the gate: its example passes and its appendix is complete."""

from __future__ import annotations

import re
from pathlib import Path

from scv_validator import strict_json_loads, validate_bundle

REPO_ROOT = Path(__file__).resolve().parents[3]
CONTRACT = REPO_ROOT / "docs" / "CONTRACT.md"
PACKAGE = Path(__file__).resolve().parents[1] / "src" / "scv_validator"

EMITTED_CODE = re.compile(r'\.add\(\s*"([a-z_]+)"|non_empty_refs\(\s*findings,\s*"([a-z_]+)"')
APPENDIX_ROW = re.compile(r"^\|\s*`([a-z_]+)`\s*\|\s*([^|]+?)\s*\|\s*$", re.MULTILINE)


def _contract_text() -> str:
    return CONTRACT.read_text(encoding="utf-8")


def _emitted_codes() -> list[str]:
    codes: list[str] = []
    for source in sorted(PACKAGE.glob("*.py")):
        for match in EMITTED_CODE.finditer(source.read_text(encoding="utf-8")):
            codes.append(match.group(1) or match.group(2))
    return codes


def _appendix_codes() -> list[str]:
    _, _, appendix = _contract_text().partition("## Appendix: finding codes")
    assert appendix, "CONTRACT.md needs an '## Appendix: finding codes' section"
    return [code for code, _ in APPENDIX_ROW.findall(appendix)]


def test_contract_example_passes_the_gate() -> None:
    match = re.search(r"```json\n(.*?)\n```", _contract_text(), re.DOTALL)
    assert match is not None, "CONTRACT.md needs a JSON example"
    report = validate_bundle(strict_json_loads(match.group(1)))
    assert report["ok"], report["findings"]


def test_every_emitted_code_is_in_the_appendix() -> None:
    emitted = set(_emitted_codes())
    documented = set(_appendix_codes())
    assert emitted == documented, {
        "missing_from_appendix": sorted(emitted - documented),
        "not_emitted": sorted(documented - emitted),
    }


def test_appendix_lists_each_code_once() -> None:
    codes = _appendix_codes()
    assert len(codes) == len(set(codes))
