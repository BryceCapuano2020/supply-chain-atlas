"""docs/CONTRACT.md stays in step with the gate: its example passes and its appendix is complete."""

from __future__ import annotations

import ast
import re
from pathlib import Path

from scv_validator import strict_json_loads, validate_bundle

REPO_ROOT = Path(__file__).resolve().parents[3]
CONTRACT = REPO_ROOT / "docs" / "CONTRACT.md"
PACKAGE = Path(__file__).resolve().parents[1] / "src" / "scv_validator"

APPENDIX_ROW = re.compile(r"^\|\s*`([a-z_]+)`\s*\|\s*([^|]+?)\s*\|\s*$", re.MULTILINE)
CODE = re.compile(r"[a-z_]+")


def _contract_text() -> str:
    return CONTRACT.read_text(encoding="utf-8")


def _literal(node: ast.expr) -> str | None:
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value if CODE.fullmatch(node.value) else None
    return None


def _code_of(call: ast.Call) -> str | None:
    """The finding code a call emits: findings.add("code", ...), check_text(f, p, v, "code"),
    or non_empty_refs(f, "code", ...). Other calls, and codes passed in as variables, are not
    counted; the rules here pass literals."""
    func = call.func
    if isinstance(func, ast.Attribute) and func.attr in {"add", "warn"} and call.args:
        return _literal(call.args[0])
    if isinstance(func, ast.Name) and func.id == "check_text" and len(call.args) >= 4:
        return _literal(call.args[3])
    if isinstance(func, ast.Name) and func.id == "non_empty_refs" and len(call.args) >= 2:
        return _literal(call.args[1])
    return None


DISPLAY_CODE = re.compile(r"display_[a-z]+")


def _emitted_codes() -> list[str]:
    codes: list[str] = []
    for source in sorted(PACKAGE.glob("*.py")):
        for node in ast.walk(ast.parse(source.read_text(encoding="utf-8"))):
            if isinstance(node, ast.Call):
                code = _code_of(node)
                if code is not None:
                    codes.append(code)
    # display.py returns its codes as (code, message) pairs, which the calls above cannot see.
    display = ast.parse((PACKAGE / "display.py").read_text(encoding="utf-8"))
    for node in ast.walk(display):
        if (
            isinstance(node, ast.Constant)
            and isinstance(node.value, str)
            and DISPLAY_CODE.fullmatch(node.value)
        ):
            codes.append(node.value)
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
