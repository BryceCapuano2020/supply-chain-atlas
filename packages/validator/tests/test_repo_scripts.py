"""sync_products.py, check_products.py, check_bundle_size.py and the illustration --check.

Each script is loaded by path. Filesystem tests use temporary directories, and the module-level
paths the scripts read are monkeypatched to point at them.
"""

from __future__ import annotations

import gzip
import json
import random
import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from tests.support import load_script

sync = load_script("sync_products")
products = load_script("check_products")
size = load_script("check_bundle_size")

SVG_OK = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1400 800">'
    '<g id="part-frame" data-node-id="frame"/><g id="part-wheel"/></svg>\n'
)
PRODUCT_ID = "demo"


def bundle_doc() -> dict[str, Any]:
    """The smallest bundle the catalogue scripts read: the index fields and their derived counts."""
    return {
        "schema_version": "2.0",
        "id": PRODUCT_ID,
        "title": "Demo",
        "subtitle": "A demo",
        "researched_at": "2026-10-10T00:00:00Z",
        "hero_node_ids": ["frame"],
        "nodes": [{"id": "frame", "label": "Frame"}],
        "claims": [],
        "sources": [],
        "places": [],
        "gaps": [],
        "illustration": {
            "asset": "illustration.svg",
            "view_box": [1400, 800],
            "parts": [
                {"node_id": "frame", "group_id": "part-frame", "explode": {"dx": 0, "dy": 0}}
            ],
        },
    }


def index_doc() -> list[dict[str, str]]:
    return [
        {
            "id": PRODUCT_ID,
            "title": "Demo",
            "subtitle": "A demo",
            "researched_at": "2026-10-10T00:00:00Z",
        }
    ]


def make_catalogue(root: Path) -> Path:
    """data/products with one valid product folder and a valid index."""
    products_dir = root / "data" / "products"
    folder = products_dir / PRODUCT_ID
    folder.mkdir(parents=True)
    (folder / "bundle.json").write_text(json.dumps(bundle_doc()), encoding="utf-8")
    (folder / "illustration.svg").write_text(SVG_OK, encoding="utf-8")
    (products_dir / "index.json").write_text(json.dumps(index_doc()), encoding="utf-8")
    return products_dir


def mutate_bundle(products_dir: Path, change: Callable[[dict[str, Any]], None]) -> None:
    path = products_dir / PRODUCT_ID / "bundle.json"
    doc = json.loads(path.read_text(encoding="utf-8"))
    change(doc)
    path.write_text(json.dumps(doc), encoding="utf-8")


def mutate_svg(products_dir: Path, text: str) -> None:
    (products_dir / PRODUCT_ID / "illustration.svg").write_text(text, encoding="utf-8")


def mutate_index(products_dir: Path, value: object) -> None:
    (products_dir / "index.json").write_text(json.dumps(value), encoding="utf-8")


# ---- sync_products -------------------------------------------------------------------------


def test_sync_copies_json_and_svg_and_skips_other_files(tmp_path: Path) -> None:
    source = make_catalogue(tmp_path)
    (source / PRODUCT_ID / ".hidden.json").write_text("{}", encoding="utf-8")
    (source / PRODUCT_ID / "notes.md").write_text("x", encoding="utf-8")
    (source / ".scratch").mkdir()
    target = tmp_path / "public" / "products"

    assert sync.sync(source, target, require_products=True) == 0

    assert (target / "index.json").is_file()
    assert (target / PRODUCT_ID / "bundle.json").is_file()
    assert (target / PRODUCT_ID / "illustration.svg").is_file()
    assert not (target / PRODUCT_ID / ".hidden.json").exists()
    assert not (target / PRODUCT_ID / "notes.md").exists()
    assert not (target / ".scratch").exists()


def test_sync_removes_stale_files_from_an_earlier_copy(tmp_path: Path) -> None:
    source = make_catalogue(tmp_path)
    target = tmp_path / "public" / "products"
    (target / "gone").mkdir(parents=True)
    (target / "gone" / "bundle.json").write_text("{}", encoding="utf-8")
    (target / "stale.txt").write_text("x", encoding="utf-8")

    sync.sync(source, target, require_products=False)

    assert not (target / "gone").exists()
    assert not (target / "stale.txt").exists()
    assert (target / PRODUCT_ID / "bundle.json").is_file()


def test_sync_without_products_is_an_error_only_when_required(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    source = tmp_path / "products"
    source.mkdir()
    (source / "index.json").write_text("[]", encoding="utf-8")
    target = tmp_path / "public"

    assert sync.sync(source, target, require_products=False) == 0
    assert "no product folders" in capsys.readouterr().err
    assert sync.sync(source, target, require_products=True) == 1


def test_sync_reports_a_missing_index_on_stderr(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    source = tmp_path / "products"
    source.mkdir()
    assert sync.sync(source, tmp_path / "public", require_products=False) == 0
    assert "no index.json" in capsys.readouterr().err


def test_sync_treats_a_file_as_no_products(tmp_path: Path) -> None:
    assert sync.product_folders(tmp_path / "absent") == []


def test_sync_main_uses_the_repository_paths_and_the_flag(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    empty = tmp_path / "products"
    empty.mkdir()
    monkeypatch.setattr(sync, "SOURCE", empty)
    monkeypatch.setattr(sync, "TARGET", tmp_path / "public")
    assert sync.main(["--require-products"]) == 1
    assert sync.main([]) == 0
    assert capsys.readouterr().err


# ---- check_products ------------------------------------------------------------------------


def test_a_valid_catalogue_passes(tmp_path: Path) -> None:
    assert products.check(make_catalogue(tmp_path)) == []


def test_missing_catalogue_directory_is_reported(tmp_path: Path) -> None:
    assert products.check(tmp_path / "nope") == [f"{products.rel(tmp_path / 'nope')} is missing"]


def test_catalogue_without_product_folders_is_reported(tmp_path: Path) -> None:
    empty = tmp_path / "products"
    empty.mkdir()
    (empty / "index.json").write_text("[]", encoding="utf-8")
    errors = products.check(empty)
    assert any("contains no product folders" in error for error in errors)


def test_folder_without_bundle_is_pending_and_the_index_then_disagrees(tmp_path: Path) -> None:
    root = make_catalogue(tmp_path)
    (root / PRODUCT_ID / "bundle.json").unlink()
    (root / PRODUCT_ID / "illustration.svg").write_text("<svg/>", encoding="utf-8")
    errors = products.check(root)
    assert not any("no bundle.json" in error for error in errors)
    assert any("no such product folder" in error and PRODUCT_ID in error for error in errors)


def test_bundle_that_is_not_json_or_not_an_object_is_reported(tmp_path: Path) -> None:
    root = make_catalogue(tmp_path)
    (root / PRODUCT_ID / "bundle.json").write_text("{not json", encoding="utf-8")
    assert any("cannot read JSON" in error for error in products.check(root))
    (root / PRODUCT_ID / "bundle.json").write_text("[1]", encoding="utf-8")
    assert any("top level must be a JSON object" in e for e in products.check(root))


def test_duplicate_keys_in_a_bundle_are_reported(tmp_path: Path) -> None:
    root = make_catalogue(tmp_path)
    (root / PRODUCT_ID / "bundle.json").write_text('{"id": "demo", "id": "x"}', encoding="utf-8")
    assert any("duplicate key" in error for error in products.check(root))


def test_bundle_id_must_match_its_folder(tmp_path: Path) -> None:
    root = make_catalogue(tmp_path)
    mutate_bundle(root, lambda doc: doc.update(id="other"))
    assert any("does not match folder" in error for error in products.check(root))


def test_illustration_must_be_an_object(tmp_path: Path) -> None:
    root = make_catalogue(tmp_path)
    mutate_bundle(root, lambda doc: doc.update(illustration="none"))
    assert any("illustration must be an object" in error for error in products.check(root))


@pytest.mark.parametrize("asset", [None, "", "dir/illustration.svg", "dir\\x.svg"])
def test_asset_must_be_a_plain_file_name(tmp_path: Path, asset: object) -> None:
    root = make_catalogue(tmp_path)
    mutate_bundle(root, lambda doc: doc["illustration"].update(asset=asset))
    assert any("must be a plain file name" in error for error in products.check(root))


def test_asset_must_exist_beside_the_bundle(tmp_path: Path) -> None:
    root = make_catalogue(tmp_path)
    mutate_bundle(root, lambda doc: doc["illustration"].update(asset="missing.svg"))
    assert any("is not beside the bundle" in error for error in products.check(root))


@pytest.mark.parametrize(
    ("svg", "message"),
    [
        ("<svg", "cannot parse SVG"),
        ('<html xmlns="http://www.w3.org/1999/xhtml"/>', "root element must be <svg>"),
        (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1400 800"><script/></svg>',
            "contains <script>",
        ),
        (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1400 800"><foreignObject/></svg>',
            "contains <foreignObject>",
        ),
        (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1400 800">'
            '<g id="part-frame" onclick="x()"/></svg>',
            "event handler",
        ),
        (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1400 800">'
            '<use href="https://example.test/x.svg#a"/></svg>',
            "points outside this file",
        ),
        (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1400"><g id="part-frame"/></svg>',
            "viewBox must have four numbers",
        ),
        (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 wide 800">'
            '<g id="part-frame"/></svg>',
            "viewBox width and height must be numbers",
        ),
        (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 800">'
            '<g id="part-frame"/></svg>',
            "viewBox is 1000 x 800 but illustration.view_box is 1400 x 800",
        ),
    ],
)
def test_svg_problems_are_reported(tmp_path: Path, svg: str, message: str) -> None:
    root = make_catalogue(tmp_path)
    mutate_svg(root, svg)
    assert any(message in error for error in products.check(root)), products.check(root)


def test_view_box_must_be_two_numbers(tmp_path: Path) -> None:
    root = make_catalogue(tmp_path)
    mutate_bundle(root, lambda doc: doc["illustration"].update(view_box=[1400, "800"]))
    assert any("must be two numbers" in error for error in products.check(root))


def test_parts_must_be_a_list(tmp_path: Path) -> None:
    root = make_catalogue(tmp_path)
    mutate_bundle(root, lambda doc: doc["illustration"].update(parts="none"))
    assert any("parts must be a list" in error for error in products.check(root))


def test_each_part_group_must_exist_in_the_svg(tmp_path: Path) -> None:
    root = make_catalogue(tmp_path)
    mutate_bundle(
        root,
        lambda doc: doc["illustration"]["parts"].append(
            {"node_id": "frame", "group_id": "part-absent", "explode": {"dx": 0, "dy": 0}}
        ),
    )
    assert any("parts[1].group_id 'part-absent'" in error for error in products.check(root))
    mutate_bundle(root, lambda doc: doc["illustration"]["parts"].append("not an object"))
    assert any("parts[2].group_id None" in error for error in products.check(root))


def test_index_must_exist(tmp_path: Path) -> None:
    root = make_catalogue(tmp_path)
    (root / "index.json").unlink()
    assert any("index.json is missing" in error for error in products.check(root))


def test_index_must_be_a_list(tmp_path: Path) -> None:
    root = make_catalogue(tmp_path)
    mutate_index(root, {"id": PRODUCT_ID})
    assert any("top level must be an array" in error for error in products.check(root))


def test_index_entries_need_an_id_and_text_fields(tmp_path: Path) -> None:
    root = make_catalogue(tmp_path)
    mutate_index(root, ["demo", {"id": PRODUCT_ID, "title": 3, "subtitle": "ok"}])
    errors = products.check(root)
    assert any("entry needs a string id" in error for error in errors)
    assert any("title must be a string" in error for error in errors)


def test_index_that_is_not_json_is_reported(tmp_path: Path) -> None:
    root = make_catalogue(tmp_path)
    (root / "index.json").write_text("{", encoding="utf-8")
    assert any("cannot read JSON" in error for error in products.check(root))


def test_index_must_list_each_folder_exactly_once_and_nothing_else(tmp_path: Path) -> None:
    root = make_catalogue(tmp_path)
    entry = {"id": PRODUCT_ID, "title": "Demo", "subtitle": "A demo"}
    mutate_index(root, [entry, entry])
    assert any("lists 'demo' more than once" in error for error in products.check(root))
    mutate_index(root, [{"id": "other", "title": "O", "subtitle": "S"}])
    errors = products.check(root)
    assert any("does not list product folder 'demo'" in error for error in errors)
    assert any("lists 'other' but no such product folder" in error for error in errors)


def test_check_main_reports_errors_on_stderr_and_passes_a_good_catalogue(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = make_catalogue(tmp_path)
    assert products.main(["--products", str(root)]) == 0
    assert "product folders, index and illustrations: ok" in capsys.readouterr().out
    mutate_svg(root, "<svg")
    assert products.main(["--products", str(root)]) == 1
    assert "cannot parse SVG" in capsys.readouterr().err


def test_rel_falls_back_to_the_absolute_path_outside_the_repository(tmp_path: Path) -> None:
    assert products.rel(tmp_path) == tmp_path.as_posix()


# ---- check_bundle_size ---------------------------------------------------------------------


def _gzip_len(data: bytes) -> int:
    return len(gzip.compress(data, compresslevel=9, mtime=0))


def make_dist(root: Path, entry_bytes: int = 2000, lazy_bytes: int = 3000) -> Path:
    """A built app. Random bytes, so gzip cannot shrink them to nothing."""
    dist = root / "dist"
    assets = dist / "assets"
    assets.mkdir(parents=True)
    noise = random.Random(7)
    (assets / "index-abc.js").write_bytes(noise.randbytes(entry_bytes))
    (assets / "vendor-def.js").write_bytes(noise.randbytes(500))
    (assets / "globe-ghi.js").write_bytes(noise.randbytes(lazy_bytes))
    (dist / "index.html").write_text(
        '<!doctype html><html><head><link rel="modulepreload" href="/assets/vendor-def.js">'
        '<script type="module" src="/assets/index-abc.js"></script></head></html>',
        encoding="utf-8",
    )
    return dist


def test_measure_classifies_entry_preload_and_lazy_chunks(tmp_path: Path) -> None:
    dist = make_dist(tmp_path)
    rows, entry_total, total = size.measure(dist)
    kinds = {file: kind for file, kind, _, _ in rows}
    assert kinds == {
        "assets/globe-ghi.js": "lazy",
        "assets/index-abc.js": "entry",
        "assets/vendor-def.js": "preload",
    }
    noise = random.Random(7)
    entry_raw = noise.randbytes(2000)
    preload_raw = noise.randbytes(500)
    lazy_raw = noise.randbytes(3000)
    assert entry_total == _gzip_len(entry_raw) + _gzip_len(preload_raw)
    assert total == entry_total + _gzip_len(lazy_raw)


def test_measure_refuses_a_missing_build(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError, match="run the web build first"):
        size.measure(tmp_path / "dist")


def test_measure_refuses_html_without_a_module_script(tmp_path: Path) -> None:
    dist = make_dist(tmp_path)
    (dist / "index.html").write_text("<html></html>", encoding="utf-8")
    with pytest.raises(ValueError, match="no module script"):
        size.measure(dist)


def test_measure_refuses_references_to_missing_assets(tmp_path: Path) -> None:
    dist = make_dist(tmp_path)
    (dist / "assets" / "vendor-def.js").unlink()
    with pytest.raises(FileNotFoundError, match="missing assets: vendor-def.js"):
        size.measure(dist)


def test_budgets_pass_when_both_totals_fit(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    dist = make_dist(tmp_path)
    assert (
        size.main(["--dist", str(dist), "--entry-budget-kb", "100", "--total-budget-kb", "100"])
        == 0
    )
    out = capsys.readouterr().out
    assert "entry (script + preloads)" in out
    assert out.count(": ok") == 2


def test_an_entry_over_budget_exits_one(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    dist = make_dist(tmp_path, entry_bytes=200_000)
    code = size.main(["--dist", str(dist), "--entry-budget-kb", "0.1", "--total-budget-kb", "900"])
    out = capsys.readouterr().out
    assert code == 1
    assert "entry (script + preloads)" in out
    assert "OVER BUDGET" in out


def test_the_total_over_budget_exits_one(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    dist = make_dist(tmp_path, lazy_bytes=400_000)
    assert size.main(["--dist", str(dist), "--total-budget-kb", "1"]) == 1
    assert "total (all JavaScript)" in capsys.readouterr().out


def test_a_missing_build_exits_two(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert size.main(["--dist", str(tmp_path / "dist")]) == 2
    assert "run the web build first" in capsys.readouterr().err


def test_default_budgets_equal_the_makefile_budgets() -> None:
    # The Makefile is the only place the budgets are set, so the defaults are read from it here.
    makefile = (Path(__file__).resolve().parents[3] / "Makefile").read_text(encoding="utf-8")

    def budget(name: str) -> float:
        match = re.search(rf"^{name} \?= (\d+(?:\.\d+)?)$", makefile, re.MULTILINE)
        assert match is not None, f"the Makefile sets {name} with ?="
        return float(match.group(1))

    assert budget("ENTRY_BUDGET_KB") == size.DEFAULT_ENTRY_BUDGET_KB
    assert budget("TOTAL_BUDGET_KB") == size.DEFAULT_TOTAL_BUDGET_KB
