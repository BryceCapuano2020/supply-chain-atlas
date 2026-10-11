"""The catalogue: catalog.json from sync_products, the cross-catalogue checks in check_products, the
research scaffold from new_product, and the gate on both fixture bundles.

Every filesystem case runs in a temporary directory. The shipped item is read, never written.
"""

from __future__ import annotations

import copy
import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest

from scv_validator import strict_json_loads, validate_bundle
from tests.support import load_script
from tests.test_repo_scripts import PRODUCT_ID, bundle_doc, index_doc, make_catalogue

merge = load_script("merge_findings")
newp = load_script("new_product")
sync = load_script("sync_products")
products = load_script("check_products")

REPO_ROOT = Path(__file__).resolve().parents[3]
SHIPPED = REPO_ROOT / "data" / "products" / "xlab-rs7" / "bundle.json"
FIXTURES = REPO_ROOT / "apps" / "web" / "src" / "test" / "fixtures"
NOW = datetime(2026, 10, 12, tzinfo=UTC)


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, doc: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def add_product(products_dir: Path, item_id: str, extra: dict[str, Any]) -> None:
    """A second valid folder: its bundle and illustration, with `extra` set on the bundle."""
    folder = products_dir / item_id
    folder.mkdir(parents=True)
    doc = copy.deepcopy(bundle_doc())
    doc["id"] = item_id
    doc.update(extra)
    write_json(folder / "bundle.json", doc)
    (folder / "illustration.svg").write_text(
        (products_dir / PRODUCT_ID / "illustration.svg").read_text(encoding="utf-8"),
        encoding="utf-8",
    )


def write_index(products_dir: Path, rows: list[dict[str, Any]]) -> None:
    write_json(products_dir / "index.json", rows)


# ---- catalog.json ----------------------------------------------------------------------------


def test_the_shipped_item_derives_the_counts_the_site_shows() -> None:
    bundle = read_json(SHIPPED)
    entry = sync.catalog_entry(bundle)
    assert entry["counts"] == {
        "parts": 16,
        "sources": 41,
        "cited": 72,
        "probable": 31,
        "open_questions": 24,
        "object_cited": 31,
        "object_probable": 31,
        "context_cited": 41,
        "context_probable": 0,
        "places": 16,
    }
    assert entry["hero_labels"] == ["Frame", "Rear derailleur", "Wheelset", "Tires"]
    assert entry["illustration_path"] == "xlab-rs7/illustration.svg"
    assert entry["number"] == bundle["number"] == 1
    assert entry["schema_version"] == "2.2"


def test_unused_source_records_do_not_inflate_catalog_counts() -> None:
    bundle = read_json(SHIPPED)
    before = sync.catalog_entry(bundle)["counts"]["sources"]
    extra = {**bundle["sources"][0], "id": "unused-source"}
    bundle["sources"].append(extra)
    assert sync.catalog_entry(bundle)["counts"]["sources"] == before


def test_a_2_0_bundle_has_no_catalog_number_or_category() -> None:
    entry = sync.catalog_entry(bundle_doc())
    assert "number" not in entry
    assert "category" not in entry
    assert entry["researched_at"] == "2026-10-10T00:00:00Z"


def test_the_derived_counts_count_distinct_parts_and_tiers() -> None:
    bundle = bundle_doc()
    bundle["illustration"]["parts"] = [
        {"node_id": "frame", "group_id": "a", "explode": {"dx": 0, "dy": 0}},
        {"node_id": "frame", "group_id": "b", "explode": {"dx": 0, "dy": 0}},
    ]
    bundle["claims"] = [
        {"id": "c1", "tier": "cited"},
        {"id": "c2", "tier": "probable"},
        {"id": "c3", "tier": "probable"},
    ]
    entry = sync.catalog_entry(bundle)
    assert entry["counts"]["parts"] == 1
    assert (entry["counts"]["cited"], entry["counts"]["probable"]) == (1, 2)


def test_build_catalog_orders_by_number_and_then_id(tmp_path: Path) -> None:
    products_dir = make_catalogue(tmp_path)
    add_product(products_dir, "zeta", {"number": 1, "category": "Z"})
    add_product(products_dir, "alpha", {"number": 2, "category": "A"})
    # The 2.0 demo item has no number, so it sorts first as 0; then by number.
    folders = sync.product_folders(products_dir)
    assert [entry["id"] for entry in sync.build_catalog(folders)] == [PRODUCT_ID, "zeta", "alpha"]


def test_sync_writes_catalog_json_beside_the_copied_products(tmp_path: Path) -> None:
    products_dir = make_catalogue(tmp_path)
    target = tmp_path / "public" / "products"
    assert sync.sync(products_dir, target, require_products=True) == 0
    catalog = read_json(target / "catalog.json")
    assert [entry["id"] for entry in catalog] == [PRODUCT_ID]
    assert catalog[0]["counts"]["parts"] == 1
    assert (target / PRODUCT_ID / "bundle.json").is_file()


def test_sync_writes_an_empty_catalog_when_no_product_exists(tmp_path: Path) -> None:
    products_dir = tmp_path / "data" / "products"
    products_dir.mkdir(parents=True)
    target = tmp_path / "public" / "products"
    assert sync.sync(products_dir, target, require_products=False) == 0
    assert read_json(target / "catalog.json") == []


def test_sync_refuses_a_bundle_it_cannot_describe_and_says_which_file(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    products_dir = make_catalogue(tmp_path)
    doc = read_json(products_dir / PRODUCT_ID / "bundle.json")
    del doc["illustration"]
    write_json(products_dir / PRODUCT_ID / "bundle.json", doc)
    assert sync.sync(products_dir, tmp_path / "public", require_products=False) == 1
    assert "bundle.json" in capsys.readouterr().err


def test_the_generated_catalog_is_git_ignored() -> None:
    rules = (REPO_ROOT / "apps" / "web" / ".gitignore").read_text(encoding="utf-8").splitlines()
    assert "public/products/" in rules


# ---- check_products: numbers and the index mirror ---------------------------------------------


def test_two_items_may_not_share_a_catalog_number(tmp_path: Path) -> None:
    products_dir = make_catalogue(tmp_path)
    doc = read_json(products_dir / PRODUCT_ID / "bundle.json")
    doc["number"] = 1
    write_json(products_dir / PRODUCT_ID / "bundle.json", doc)
    add_product(products_dir, "other", {"number": 1})
    row = {"title": "Demo", "subtitle": "A demo", "researched_at": "2026-10-10T00:00:00Z"}
    write_index(
        products_dir,
        [
            {"id": PRODUCT_ID, "number": 1, **row},
            {"id": "other", "number": 1, **row},
        ],
    )
    errors = products.check(products_dir)
    assert errors == ["number 1 is used by demo, other; each item needs its own"]


def test_a_catalog_number_must_be_a_positive_integer(tmp_path: Path) -> None:
    products_dir = make_catalogue(tmp_path)
    doc = read_json(products_dir / PRODUCT_ID / "bundle.json")
    doc["number"] = 0
    write_json(products_dir / PRODUCT_ID / "bundle.json", doc)
    assert any(
        "number must be a positive integer" in error for error in products.check(products_dir)
    )


@pytest.mark.parametrize("number", [True, "1", 1.5])
def test_a_catalog_number_must_be_an_integer_not_a_bool_or_text(
    tmp_path: Path, number: object
) -> None:
    products_dir = make_catalogue(tmp_path)
    doc = read_json(products_dir / PRODUCT_ID / "bundle.json")
    doc["number"] = number
    write_json(products_dir / PRODUCT_ID / "bundle.json", doc)
    assert any("positive integer" in error for error in products.check(products_dir))


def test_an_index_entry_must_repeat_its_bundles_number(tmp_path: Path) -> None:
    products_dir = make_catalogue(tmp_path)
    doc = read_json(products_dir / PRODUCT_ID / "bundle.json")
    doc["number"] = 7
    write_json(products_dir / PRODUCT_ID / "bundle.json", doc)
    errors = products.check(products_dir)
    assert any(f"{PRODUCT_ID}.number is None but its bundle has 7" in error for error in errors)


def test_an_index_entry_with_a_stale_summary_is_reported(tmp_path: Path) -> None:
    products_dir = make_catalogue(tmp_path)
    doc = read_json(products_dir / PRODUCT_ID / "bundle.json")
    doc["summary"] = "A fresh summary for the bundle, one plain sentence."
    write_json(products_dir / PRODUCT_ID / "bundle.json", doc)
    index = index_doc()
    index[0]["summary"] = "An old summary that the index still holds."
    write_index(products_dir, index)
    assert any(f"{PRODUCT_ID}.summary" in error for error in products.check(products_dir))


def test_an_index_that_mirrors_every_field_passes(tmp_path: Path) -> None:
    products_dir = make_catalogue(tmp_path)
    doc = read_json(products_dir / PRODUCT_ID / "bundle.json")
    doc.update(
        number=1,
        category="Demo",
        summary="A demo bundle with a summary that is long enough to read.",
        revised_at="2026-10-11T00:00:00Z",
    )
    write_json(products_dir / PRODUCT_ID / "bundle.json", doc)
    write_index(
        products_dir,
        [
            {
                "id": PRODUCT_ID,
                "title": "Demo",
                "subtitle": "A demo",
                "number": 1,
                "category": "Demo",
                "summary": "A demo bundle with a summary that is long enough to read.",
                "researched_at": "2026-10-10T00:00:00Z",
                "revised_at": "2026-10-11T00:00:00Z",
            }
        ],
    )
    assert products.check(products_dir) == []


def test_a_scaffolded_research_folder_with_no_product_is_not_checked(tmp_path: Path) -> None:
    products_dir = make_catalogue(tmp_path)
    scaffold = tmp_path / "research" / "not-built-yet"
    scaffold.mkdir(parents=True)
    write_json(scaffold / "meta.json", {"number": 2, "category": "Demo", "summary": ""})
    write_json(scaffold / "base.json", {"schema_version": "2.0", "id": "not-built-yet"})
    assert products.check(products_dir) == []


# ---- new_product: the scaffold ---------------------------------------------------------------


def scaffold_args(item_id: str = "coffee-grinder", number: str = "2") -> list[str]:
    return [
        "--id",
        item_id,
        "--number",
        number,
        "--title",
        "Coffee grinder",
        "--category",
        "Kitchen appliance",
    ]


def test_the_scaffold_writes_the_research_folder_and_nothing_under_data(tmp_path: Path) -> None:
    assert newp.main(scaffold_args(), root=tmp_path) == 0
    research = tmp_path / "research" / "coffee-grinder"
    assert read_json(research / "meta.json") == {
        "number": 2,
        "category": "Kitchen appliance",
        "summary": "",
    }
    base = read_json(research / "base.json")
    assert base["schema_version"] == "2.0"
    for name in ("hero_node_ids", "sources", "snapshots", "nodes", "claims", "edges", "places"):
        assert base[name] == []
    assert read_json(research / "chapters.json") == {"findings_files": [], "chapters": []}
    assert (research / "findings" / "base-patches.json").is_file()
    assert (research / "findings" / "example.json.txt").is_file()
    assert (research / "CHANGELOG.md").is_file()
    readme = (research / "README.md").read_text(encoding="utf-8")
    assert "docs/CONTRIBUTING.md" in readme
    drawing = tmp_path / "data" / "products" / "coffee-grinder" / "illustration.svg"
    assert drawing.is_file()
    assert not (tmp_path / "data" / "products" / "coffee-grinder" / "bundle.json").exists()


def test_the_scaffold_refuses_to_overwrite_an_existing_folder(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert newp.main(scaffold_args(), root=tmp_path) == 0
    meta = tmp_path / "research" / "coffee-grinder" / "meta.json"
    before = meta.read_text(encoding="utf-8")
    assert newp.main(scaffold_args(), root=tmp_path) == 1
    assert "never overwrites" in capsys.readouterr().err
    assert meta.read_text(encoding="utf-8") == before


def test_the_scaffold_refuses_an_id_that_is_already_a_product(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    (tmp_path / "data" / "products" / "coffee-grinder").mkdir(parents=True)
    assert newp.main(scaffold_args(), root=tmp_path) == 1
    assert "already exists" in capsys.readouterr().err
    assert not (tmp_path / "research" / "coffee-grinder").exists()


@pytest.mark.parametrize(
    ("override", "fragment"),
    [
        (("--id", "Bad Id"), "--id"),
        (("--id", "-leading"), "--id"),
        (("--number", "0"), "--number"),
        (("--title", "!!!"), "--title"),
        (("--category", "C" * 41), "--category"),
        (("--category", ""), "--category"),
    ],
)
def test_the_scaffold_refuses_bad_arguments_with_exit_code_two(
    tmp_path: Path, capsys: pytest.CaptureFixture[str], override: tuple[str, str], fragment: str
) -> None:
    # The --flag=value form lets a value that starts with a dash reach the checks.
    flag, value = override
    args = scaffold_args()
    position = args.index(flag)
    args[position : position + 2] = [f"{flag}={value}"]
    assert newp.main(args, root=tmp_path) == 2
    assert fragment in capsys.readouterr().err
    assert not (tmp_path / "research").exists()


def test_the_merge_refuses_a_scaffold_with_a_message_that_says_what_to_do(tmp_path: Path) -> None:
    newp.main(scaffold_args(), root=tmp_path)
    with pytest.raises(SystemExit, match="has no findings yet"):
        merge.main(["--product", "coffee-grinder"], root=tmp_path)


def test_the_catalogue_check_tolerates_a_scaffold_beside_a_built_product(tmp_path: Path) -> None:
    products_dir = make_catalogue(tmp_path)
    newp.main(scaffold_args(), root=tmp_path)
    assert products.check(products_dir) == []


def test_the_scaffold_meta_summary_is_empty_so_the_gate_cannot_pass_it(tmp_path: Path) -> None:
    newp.main(scaffold_args(), root=tmp_path)
    meta = read_json(tmp_path / "research" / "coffee-grinder" / "meta.json")
    assert meta["summary"] == ""


# ---- the fixtures and the shipped item pass the gate -----------------------------------------


@pytest.mark.parametrize("name", ["test-bike.bundle.json", "test-kettle.bundle.json"])
def test_each_fixture_bundle_passes_the_gate_with_no_findings(name: str) -> None:
    report = validate_bundle(
        strict_json_loads((FIXTURES / name).read_text(encoding="utf-8")), now=NOW
    )
    assert report["ok"], report["findings"]
    assert report["warnings"] == []


def test_the_fixtures_are_schema_2_2_items_and_the_kettle_is_not_a_product() -> None:
    kettle = read_json(FIXTURES / "test-kettle.bundle.json")
    bike = read_json(FIXTURES / "test-bike.bundle.json")
    assert kettle["schema_version"] == bike["schema_version"] == "2.2"
    assert kettle["id"] == "test-kettle"
    index_ids = {entry["id"] for entry in read_json(REPO_ROOT / "data" / "products" / "index.json")}
    assert "test-kettle" not in index_ids
    assert not (REPO_ROOT / "data" / "products" / "test-kettle").exists()


def test_the_shipped_item_passes_the_gate_and_the_catalogue_check() -> None:
    report = validate_bundle(read_json(SHIPPED), now=NOW)
    assert report["ok"], report["findings"]
    assert products.check(REPO_ROOT / "data" / "products") == []


def test_the_shipped_item_keeps_its_hero_parts_lead_claims() -> None:
    bundle = read_json(SHIPPED)
    nodes = {node["id"]: node for node in bundle["nodes"]}
    for hero in bundle["hero_node_ids"]:
        assert nodes[hero]["lead_claim_ids"], hero
