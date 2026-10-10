"""The registry in the pipeline: the merge fills records from the registry and refuses drift,
new_product refuses a number another folder holds, and sync writes the catalogue and the index."""

from __future__ import annotations

import json
import shutil
from pathlib import Path
from typing import Any

import pytest

from scv_validator import validate_bundle
from tests.support import load_script
from tests.test_merge_findings import PRODUCT, build_repo, bundle_of, edit, run, write_json

REPO = Path(__file__).resolve().parents[3]
merge = load_script("merge_findings")
new_product = load_script("new_product")
sync = load_script("sync_products")
products = load_script("check_products")


def maker_records(label: str, aliases: list[str] | None = None) -> list[dict[str, Any]]:
    return (
        [
            {
                "id": "mk-maker-a",
                "label": "Maker A",
                "kind": "company",
                "aliases": aliases or [],
                "country": None,
            }
        ]
        if label == "Maker A"
        else []
    )


def name_maker(root: Path, label: str, aliases: list[str] | None = None) -> None:
    """Record the synthetic maker in the registry and name it by id in its findings."""
    write_json(root / "data" / "registry" / "makers.json", maker_records("Maker A", aliases))
    write_json(root / "data" / "registry" / "places.json", [])

    def name(doc: dict[str, Any]) -> None:
        node = next(n for n in doc["nodes"] if n["id"] == "maker")
        node.pop("registry", None)
        node.pop("registry_reason", None)
        node.update(registry_id="mk-maker-a", label=label)

    edit(root / "research" / PRODUCT / "findings" / "frame.json", name)


def test_the_merge_takes_the_label_from_the_record(tmp_path: Path) -> None:
    root = build_repo(tmp_path)
    name_maker(root, "Maker A")
    assert run(root) == 0
    maker = next(n for n in bundle_of(root)["nodes"] if n["id"] == "maker")
    assert maker["registry_id"] == "mk-maker-a"
    assert maker["label"] == "Maker A"


def test_the_merge_accepts_an_alias_and_writes_the_record_label(tmp_path: Path) -> None:
    root = build_repo(tmp_path)
    name_maker(root, "Maker Alpha", aliases=["Maker Alpha"])
    write_json(
        root / "data" / "registry" / "makers.json",
        [
            {
                "id": "mk-maker-a",
                "label": "Maker A",
                "kind": "company",
                "aliases": ["Maker Alpha"],
                "country": None,
            }
        ],
    )
    assert run(root) == 0
    maker = next(n for n in bundle_of(root)["nodes"] if n["id"] == "maker")
    assert maker["label"] == "Maker A"


def test_the_merge_refuses_a_label_that_drifts_from_the_record(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = build_repo(tmp_path)
    name_maker(root, "Maker Z")
    with pytest.raises(SystemExit, match="integrity failure"):
        run(root)
    assert "REG node maker label 'Maker Z' is neither 'Maker A' nor one of its aliases" in (
        capsys.readouterr().out
    )


def test_the_merge_refuses_an_id_the_registry_does_not_hold(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = build_repo(tmp_path)
    name_maker(root, "Maker A")
    write_json(root / "data" / "registry" / "makers.json", [])
    with pytest.raises(SystemExit, match="integrity failure"):
        run(root)
    assert "names maker mk-maker-a, not in the registry" in capsys.readouterr().out


def test_a_merged_registry_bundle_passes_the_gate(tmp_path: Path) -> None:
    root = build_repo(tmp_path)
    name_maker(root, "Maker A")
    assert run(root) == 0
    assert validate_bundle(bundle_of(root))["ok"] is True


# ---- new_product: a number or an id that another folder holds --------------------------------


def write_research(root: Path, folder: str, number: int) -> None:
    write_json(
        root / "research" / folder / "meta.json", {"number": number, "category": "C", "summary": ""}
    )


def test_new_product_refuses_a_number_another_folder_holds(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    write_research(tmp_path, "existing", 1)
    status = new_product.main(
        ["--id", "fresh", "--number", "1", "--title", "Fresh", "--category", "Kettle"],
        root=tmp_path,
    )
    assert status == 1
    assert "number 1 is already used by research/existing" in capsys.readouterr().err
    assert not (tmp_path / "research" / "fresh").exists()


def test_new_product_accepts_an_unused_number_and_explains_the_registry(tmp_path: Path) -> None:
    write_research(tmp_path, "existing", 1)
    status = new_product.main(
        ["--id", "fresh", "--number", "2", "--title", "Fresh", "--category", "Kettle"],
        root=tmp_path,
    )
    assert status == 0
    readme = (tmp_path / "research" / "fresh" / "README.md").read_text(encoding="utf-8")
    assert "data/registry/makers.json" in readme and "registry_id" in readme


def test_new_product_refuses_a_number_the_index_holds(tmp_path: Path) -> None:
    index = tmp_path / "data" / "products" / "index.json"
    index.parent.mkdir(parents=True)
    index.write_text(
        json.dumps([{"id": "shipped", "number": 3, "title": "T", "subtitle": "S"}]),
        encoding="utf-8",
    )
    assert new_product.taken_numbers(tmp_path) == {3: "data/products/shipped"}
    status = new_product.main(
        ["--id", "fresh", "--number", "3", "--title", "Fresh", "--category", "Kettle"],
        root=tmp_path,
    )
    assert status == 1


# ---- sync: minified catalogue, the registry index, and the checker -----------------------------


def test_sync_writes_a_minified_catalogue_and_the_registry_index(tmp_path: Path) -> None:
    source = tmp_path / "data" / "products"
    shutil.copytree(REPO / "data" / "products" / "xlab-rs7", source / "xlab-rs7")
    shutil.copy2(REPO / "data" / "products" / "index.json", source / "index.json")
    shutil.copytree(REPO / "data" / "registry", tmp_path / "data" / "registry")
    target = tmp_path / "public"
    assert sync.sync(source, target, require_products=True) == 0

    catalog = (target / "catalog.json").read_text(encoding="utf-8")
    assert catalog.count("\n") == 1 and "\n " not in catalog
    entry = json.loads(catalog)[0]
    assert entry["illustration_view_box"] == [1400, 800]
    assert entry["maker_registry_ids"] == sorted(entry["maker_registry_ids"])
    assert "mk-shimano" in entry["maker_registry_ids"]
    assert (
        entry["counts"]["object_cited"] + entry["counts"]["context_cited"]
        == entry["counts"]["cited"]
    )
    assert (
        entry["counts"]["object_probable"] + entry["counts"]["context_probable"]
        == entry["counts"]["probable"]
    )

    index = json.loads((target / "registry-index.json").read_text(encoding="utf-8"))
    assert index["makers"]["mk-shimano"] == ["xlab-rs7"]
    assert index["places"]["pl-san-francisco"] == ["xlab-rs7"]


def test_check_products_reports_a_registry_id_that_is_not_listed(tmp_path: Path) -> None:
    source = tmp_path / "data" / "products"
    shutil.copytree(REPO / "data" / "products" / "xlab-rs7", source / "xlab-rs7")
    shutil.copy2(REPO / "data" / "products" / "index.json", source / "index.json")
    shutil.copytree(REPO / "data" / "registry", tmp_path / "data" / "registry")
    bundle_path = source / "xlab-rs7" / "bundle.json"
    bundle = json.loads(bundle_path.read_text(encoding="utf-8"))
    next(n for n in bundle["nodes"] if n["id"] == "shimano")["registry_id"] = "mk-nobody"
    bundle_path.write_text(json.dumps(bundle), encoding="utf-8")
    errors, warnings = products.check_with_warnings(source)
    assert any("registry_unknown_id" in error for error in errors)
    assert warnings == [] or all(w["code"] == "registry_unused" for w in warnings)


def test_check_products_passes_the_shipped_catalogue() -> None:
    errors, warnings = products.check_with_warnings(REPO / "data" / "products")
    assert errors == []
    assert warnings == []
