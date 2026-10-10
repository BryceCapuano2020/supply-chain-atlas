"""The parity corpus: the gate reports the codes each case expects, and the corpus is current.

tests/corpus holds one directory per case, with the bundle and the expected verdict (see
scripts/make_corpus.py). The TypeScript test (apps/web/src/test/parity.node.test.ts) reads the same
directories and asserts that zod and validateBundle reach the same verdict.
"""

from __future__ import annotations

import ast
import json
from pathlib import Path
from typing import Any

import pytest

from scv_validator import validate_bundle
from scv_validator.jsonio import strict_json_loads
from tests.support import load_script

CORPUS = Path(__file__).resolve().parent / "corpus"
PACKAGE = Path(__file__).resolve().parents[1] / "src" / "scv_validator"
CASES = sorted(path for path in CORPUS.iterdir() if path.is_dir())
make_corpus: Any = load_script("make_corpus")

# Codes that no JSON file can carry, so no corpus case reports them. The gate tests them directly.
NOT_IN_JSON = frozenset({"non_finite_number"})
# Cross-catalogue codes: the registry files and every bundle against them (tests/test_registry.py).
CATALOGUE = frozenset(
    {
        "registry_coordinates",
        "registry_country",
        "registry_duplicate",
        "registry_duplicate_alias",
        "registry_duplicate_place",
        "registry_label",
        "registry_precision",
        "registry_record",
        "registry_unknown_id",
        "registry_unused",
    }
)
# Warnings are not errors, so the corpus does not expect them.
WARNINGS = frozenset({"snapshot_unverified_capture"})


def _case_expectation(path: Path) -> dict[str, Any]:
    loaded: dict[str, Any] = json.loads((path / "expected.json").read_text(encoding="utf-8"))
    return loaded


def _gate_codes(path: Path) -> tuple[bool, list[str]]:
    bundle = strict_json_loads((path / "bundle.json").read_text(encoding="utf-8"))
    report = validate_bundle(bundle)
    return report["ok"], sorted({finding["code"] for finding in report["findings"]})


@pytest.mark.parametrize("case", CASES, ids=lambda path: path.name)
def test_the_gate_reports_exactly_the_expected_codes(case: Path) -> None:
    expected = _case_expectation(case)
    ok, codes = _gate_codes(case)
    assert {"ok": ok, "codes": codes} == {"ok": expected["ok"], "codes": expected["codes"]}


def test_the_corpus_is_the_output_of_its_generator(tmp_path: Path) -> None:
    """Running scripts/make_corpus.py again writes the same files: the corpus is not hand-edited."""
    original = make_corpus.CORPUS
    make_corpus.CORPUS = tmp_path / "corpus"
    try:
        assert make_corpus.main() == 0
    finally:
        make_corpus.CORPUS = original
    fresh = sorted(
        path.relative_to(tmp_path / "corpus") for path in (tmp_path / "corpus").rglob("*")
    )
    current = sorted(path.relative_to(CORPUS) for path in CORPUS.rglob("*"))
    assert fresh == current
    for path in fresh:
        if (tmp_path / "corpus" / path).is_file():
            assert (tmp_path / "corpus" / path).read_bytes() == (CORPUS / path).read_bytes(), path


def test_every_case_directory_has_its_two_files() -> None:
    for case in CASES:
        assert sorted(item.name for item in case.iterdir()) == ["bundle.json", "expected.json"]


def _emitted_codes() -> set[str]:
    codes: set[str] = set()
    for source in sorted(PACKAGE.glob("*.py")):
        for node in ast.walk(ast.parse(source.read_text(encoding="utf-8"))):
            if not isinstance(node, ast.Call):
                continue
            func = node.func
            if isinstance(func, ast.Attribute) and func.attr in {"add", "warn"} and node.args:
                first = node.args[0]
                if isinstance(first, ast.Constant) and isinstance(first.value, str):
                    codes.add(first.value)
            if isinstance(func, ast.Name) and func.id == "check_text" and len(node.args) >= 4:
                fourth = node.args[3]
                if isinstance(fourth, ast.Constant) and isinstance(fourth.value, str):
                    codes.add(fourth.value)
            if isinstance(func, ast.Name) and func.id == "non_empty_refs" and len(node.args) >= 2:
                second = node.args[1]
                if isinstance(second, ast.Constant) and isinstance(second.value, str):
                    codes.add(second.value)
    # The display rule's codes are returned as pairs from display_problems, so they are listed here.
    codes.update({"display_control", "display_whitespace", "display_markup", "display_length"})
    return codes


def test_every_code_the_gate_can_report_from_a_file_has_a_case() -> None:
    covered: set[str] = set()
    for case in CASES:
        covered.update(_case_expectation(case)["codes"])
    missing = _emitted_codes() - covered - NOT_IN_JSON - CATALOGUE - WARNINGS
    assert missing == set(), sorted(missing)
