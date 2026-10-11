"""The path a new study takes, end to end, in a temporary repository.

The test scaffolds a study with new_product.py, writes its findings in code, draws its
illustration from the scaffold's template, and runs the merge, the illustration checker, the gate
and the catalogue check. If a step of the walk-through in docs/CONTRIBUTING.md (Adding a study)
stops working, this test fails first. Nothing is written under the repository.
"""

from __future__ import annotations

import hashlib
import importlib.util
import json
import sys
from pathlib import Path
from typing import Any

import pytest

from scv_validator import validate_bundle
from tests.support import load_script, place

ITEM = "test-lamp"
RAW_NAME = "lumen-listing-0123456789abcdef.txt"
RAW_TEXT = "Head: aluminum alloy shade. Cap: listed on the parts table. Base: a separate part.\n"
SNAPSHOT = "Head: aluminum alloy shade. Cap: listed on the parts table. Base: a separate part."
STAMP = "2026-10-10T03:00:00Z"
REPO = Path(__file__).resolve().parents[3]


def _sha(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _load_illustration_checker() -> Any:
    path = REPO / "scripts" / "illustrations" / "check_illustration.py"
    spec = importlib.util.spec_from_file_location("check_illustration_under_test", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def _write(path: Path, doc: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _cited(claim_id: str, subject: str, statement: str, quote: str, locator: str) -> dict[str, Any]:
    return {
        "id": claim_id,
        "subject_id": subject,
        "predicate": "listed_as",
        "value": quote,
        "statement": statement,
        "status": "documented",
        "scope": "published_build",
        "tier": "cited",
        "citations": [
            {
                "source_id": "lumen-listing",
                "snapshot_id": "lumen-snap",
                "locator": locator,
                "quote": quote,
            }
        ],
        "premise_claim_ids": [],
        "conflicts_with": [],
    }


def scaffold_study(root: Path) -> Path:
    """The study a walk-through produces: scaffold, raw capture, base, findings, meta, chapters."""
    new_product = load_script("new_product")
    assert (
        new_product.main(
            ["--id", ITEM, "--number", "2", "--title", "Test Lamp", "--category", "Desk lamp"],
            root=root,
        )
        == 0
    )
    tokens = root / "apps" / "web" / "src" / "styles"
    tokens.mkdir(parents=True)
    (tokens / "tokens.css").write_text(
        (REPO / "apps" / "web" / "src" / "styles" / "tokens.css").read_text(encoding="utf-8"),
        encoding="utf-8",
    )
    research = root / "research" / ITEM
    raw = research / "raw" / RAW_NAME
    raw.parent.mkdir(parents=True, exist_ok=True)
    raw.write_text(RAW_TEXT, encoding="utf-8")

    base = json.loads((research / "base.json").read_text(encoding="utf-8"))
    base["subtitle"] = "A desk lamp sold through an example listing"
    base["product_scope"] = "The listing names each part; no part was inspected."
    base["hero_node_ids"] = ["body"]
    base["nodes"] = [
        {
            "id": "lamp",
            "label": "Test Lamp",
            "kind": "product",
            "category": "lamp",
            "chain_tier": 0,
            "claim_ids": [],
        }
    ]
    _write(research / "base.json", base)

    snapshot = {
        "id": "lumen-snap",
        "source_id": "lumen-listing",
        "original_url": "https://lamp.example.test/listing",
        "capture_method": "direct_http_capture",
        "retrieved_at": STAMP,
        "content": SNAPSHOT,
        "sha256": _sha(SNAPSHOT),
        "raw_text_path": f"research/{ITEM}/raw/{RAW_NAME}",
    }
    findings = {
        "sources": [
            {
                "id": "lumen-listing",
                "title": "Lumen Testworks listing",
                "publisher": "Example Retail Co",
                "url": "https://lamp.example.test/listing",
                "kind": "retailer",
                "retrieved_at": STAMP,
            }
        ],
        "snapshots": [snapshot],
        "nodes": [
            {
                "id": "body",
                "label": "Lamp head",
                "kind": "component",
                "category": "head",
                "chain_tier": 1,
                "claim_ids": ["body-listing"],
            },
            {
                "id": "base",
                "label": "Lamp base",
                "kind": "component",
                "category": "base",
                "chain_tier": 1,
                "claim_ids": ["base-listing", "base-unknown"],
            },
            {
                "id": "cap",
                "label": "Lamp cap",
                "kind": "component",
                "category": "cap",
                "chain_tier": 1,
                "claim_ids": ["cap-listing"],
            },
        ],
        "claims": [
            _cited(
                "body-listing",
                "body",
                "The listing gives the head as aluminum alloy.",
                "Head: aluminum alloy shade.",
                "Parts list, Head row",
            ),
            _cited(
                "base-listing",
                "base",
                "The listing names the base as a separate part.",
                "Base: a separate part.",
                "Parts list, Base row",
            ),
            _cited(
                "cap-listing",
                "cap",
                "The listing names a cap on the parts table.",
                "Cap: listed on the parts table.",
                "Parts table",
            ),
            {
                "id": "base-unknown",
                "subject_id": "base",
                "predicate": "maker",
                "value": "not named",
                "statement": "Unverified: no source in this study names who makes the base.",
                "status": "unknown",
                "scope": "published_build",
                "tier": "cited",
                "citations": [],
                "premise_claim_ids": [],
                "conflicts_with": [],
            },
        ],
        "edges": [
            {
                "id": "body-in-lamp",
                "source": "body",
                "target": "lamp",
                "relationship": "part_of",
                "claim_ids": ["body-listing"],
            },
            {
                "id": "base-in-lamp",
                "source": "base",
                "target": "lamp",
                "relationship": "part_of",
                "claim_ids": ["base-listing"],
            },
            {
                "id": "cap-in-lamp",
                "source": "cap",
                "target": "lamp",
                "relationship": "part_of",
                "claim_ids": ["cap-listing"],
            },
        ],
        "places": [],
        "processes": [],
        "gaps": [
            {
                "id": "base-maker",
                "title": "Who makes the base?",
                "description": "No source names the company that makes this base.",
                "node_ids": ["body", "base"],
            }
        ],
    }
    _write(research / "findings" / "lamp.json", findings)
    chapter_ids = ["head", "base", "cap", "listing", "open", "method"]
    _write(
        research / "chapters.json",
        {
            "findings_files": ["lamp"],
            "chapters": [
                {"id": cid, "title": title, "node_ids": nodes, "claim_ids": claims}
                for cid, title, nodes, claims in [
                    ("head", "The lamp head", ["body"], ["body-listing"]),
                    ("base", "The lamp base", ["base"], ["base-listing", "base-unknown"]),
                    ("cap", "The cap", ["cap"], ["cap-listing"]),
                    ("listing", "What the listing names", ["lamp", "body"], ["body-listing"]),
                    ("open", "What is open", ["base"], ["base-unknown"]),
                    ("method", "How the parts join", ["lamp", "cap"], ["cap-listing"]),
                ]
            ],
        },
    )
    assert len(chapter_ids) == 6
    _write(
        research / "meta.json",
        {
            "number": 2,
            "category": "Desk lamp",
            "summary": "A desk lamp with a head, a base and a cap, as its listing names them.",
            "nodes": {"body": {"lead_claim_ids": ["body-listing"]}},
        },
    )
    return research


def test_the_scaffold_then_merge_gate_and_catalogue_pass(tmp_path: Path) -> None:
    root = tmp_path
    research = scaffold_study(root)
    drawing = root / "data" / "products" / ITEM / "illustration.svg"
    assert drawing.is_file(), "the scaffold copies the illustration template into data/products"
    assert not (root / "data" / "products" / ITEM / "bundle.json").exists()

    checker = _load_illustration_checker()
    assert checker.main(["--write", ITEM, "--root", str(root)]) == 0
    assert (research / "findings" / "illustration.json").is_file()

    merge = load_script("merge_findings")
    assert merge.main(["--product", ITEM], root=root) == 0
    bundle_path = root / "data" / "products" / ITEM / "bundle.json"
    assert bundle_path.is_file()
    assert merge.main(["--check"], root=root) == 0

    assert checker.main(["--check", ITEM, "--root", str(root)]) == 0

    bundle = json.loads(bundle_path.read_text(encoding="utf-8"))
    report = validate_bundle(bundle)
    assert report["ok"], report["findings"]
    assert report["warnings"] == []

    products = load_script("check_products")
    assert products.check(root / "data" / "products") == []


def test_a_base_without_patches_and_claims_without_optional_keys_still_merge(
    tmp_path: Path,
) -> None:
    root = tmp_path
    research = scaffold_study(root)
    (research / "findings" / "base-patches.json").unlink()
    findings = json.loads((research / "findings" / "lamp.json").read_text(encoding="utf-8"))
    for claim in findings["claims"]:
        del claim["premise_claim_ids"]
        del claim["conflicts_with"]
    _write(research / "findings" / "lamp.json", findings)
    checker = _load_illustration_checker()
    assert checker.main(["--write", ITEM, "--root", str(root)]) == 0
    merge = load_script("merge_findings")
    assert merge.main(["--product", ITEM], root=root) == 0
    bundle = json.loads(
        (root / "data" / "products" / ITEM / "bundle.json").read_text(encoding="utf-8")
    )
    claim = next(c for c in bundle["claims"] if c["id"] == "body-listing")
    assert claim["premise_claim_ids"] == [] and claim["conflicts_with"] == []


def test_an_unknown_claim_with_no_citation_is_accepted_and_draws_no_line(tmp_path: Path) -> None:
    root = tmp_path
    research = scaffold_study(root)
    findings = json.loads((research / "findings" / "lamp.json").read_text(encoding="utf-8"))
    findings["edges"].append(
        {
            "id": "base-maker-line",
            "source": "base",
            "target": "lamp",
            "relationship": "part_of",
            "claim_ids": ["base-unknown"],
        }
    )
    _write(research / "findings" / "lamp.json", findings)
    checker = _load_illustration_checker()
    assert checker.main(["--write", ITEM, "--root", str(root)]) == 0
    merge = load_script("merge_findings")
    with pytest.raises(SystemExit, match="integrity failure"):
        merge.main(["--product", ITEM], root=root)


def test_a_country_must_be_an_iso_code_in_the_gate_and_accepts_germany() -> None:
    german = place("pl-berlin", country="DE")
    assert "bad_country" not in codes_for(german)
    unknown = place("pl-nowhere", country="ZZ")
    assert "bad_country" in codes_for(unknown)


def codes_for(record: dict[str, Any]) -> set[str]:
    """The codes the gate reports for one place, in a bundle that holds nothing else."""
    from tests.support import valid_bundle

    bundle = valid_bundle()
    bundle["places"] = [record]
    return {f["code"] for f in validate_bundle(bundle)["findings"]}


def test_the_merge_and_the_gate_read_the_same_country_table() -> None:
    merge = load_script("merge_findings")
    from scv_validator.common import ISO_COUNTRIES

    assert set(merge.COUNTRY_NAMES) == set(ISO_COUNTRIES)
    assert len(ISO_COUNTRIES) == 249
    assert merge.COUNTRY_NAMES["CI"] == "Côte d'Ivoire"


def test_one_sentence_vectors_hold_for_the_merge_and_the_gate() -> None:
    merge = load_script("merge_findings")
    vectors = json.loads(
        (REPO / "packages" / "validator" / "tests" / "vectors" / "summary.json").read_text(
            encoding="utf-8"
        )
    )
    from scv_validator.sentence import is_one_sentence

    for case in vectors:
        assert merge.is_one_sentence(case["input"]) is case["ok"], case["id"]
        assert is_one_sentence(case["input"]) is case["ok"], case["id"]
    assert merge.is_one_sentence("Pekan.Which factory made it?") is False


def test_sync_refuses_an_index_that_disagrees_with_the_folders(tmp_path: Path) -> None:
    root = tmp_path
    scaffold_study(root)
    checker = _load_illustration_checker()
    checker.main(["--write", ITEM, "--root", str(root)])
    merge = load_script("merge_findings")
    merge.main(["--product", ITEM], root=root)
    sync = load_script("sync_products")
    index = root / "data" / "products" / "index.json"
    index.write_text("[]\n", encoding="utf-8")
    assert sync.sync(root / "data" / "products", root / "public", require_products=False) == 1
