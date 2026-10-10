#!/usr/bin/env python3
"""Copy data/products to apps/web/public/products (generated, gitignored).

Runs as predev and prebuild of the web app. The output is rebuilt from scratch so it always
matches data/products. index.json is copied even when no product folders exist yet, so the app
can report an empty catalogue instead of a missing file. Only .json and .svg files are copied from
product folders, and dot-files are skipped. Pass --require-products to exit 1 when no product
folder exists (for CI, where an empty catalogue is a mistake).

It also writes catalog.json: one entry per product with its index fields, the counts derived from
the bundle (parts, sources, cited and probable claims, open questions, places), its hero part labels
and the illustration path relative to products/. The app reads catalog.json for the catalogue page.
"""

import argparse
import json
import shutil
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
SOURCE = REPO_ROOT / "data" / "products"
TARGET = REPO_ROOT / "apps" / "web" / "public" / "products"
INDEX_NAME = "index.json"
CATALOG_NAME = "catalog.json"
COPIED_SUFFIXES = frozenset({".json", ".svg"})
# The bundle fields a catalog entry repeats when the bundle has them (schema 2.1 items, and 2.0).
CATALOG_FIELDS = ("number", "category", "summary", "researched_at", "revised_at")


def product_folders(source: Path) -> list[Path]:
    if not source.is_dir():
        return []
    return sorted(
        child for child in source.iterdir() if child.is_dir() and not child.name.startswith(".")
    )


def _ignore_unpublished(directory: str, names: list[str]) -> set[str]:
    """copytree filter: skip dot-entries and files that are not .json or .svg. Keep directories."""
    ignored: set[str] = set()
    for name in names:
        is_dir = Path(directory, name).is_dir()
        if name.startswith(".") or (not is_dir and Path(name).suffix not in COPIED_SUFFIXES):
            ignored.add(name)
    return ignored


def catalog_entry(bundle: dict[str, Any]) -> dict[str, Any]:
    """One catalog item: the index fields, the counts derived from the bundle and the hero labels.

    `parts` counts the distinct nodes that have an illustration part. `cited` and `probable` count
    claims by tier, and `open_questions` counts the bundle's gaps.
    """
    illustration = bundle["illustration"]
    claims = bundle["claims"]
    labels = {node["id"]: node["label"] for node in bundle["nodes"]}
    entry: dict[str, Any] = {
        "id": bundle["id"],
        "title": bundle["title"],
        "subtitle": bundle["subtitle"],
        "schema_version": bundle["schema_version"],
    }
    for field in CATALOG_FIELDS:
        if field in bundle:
            entry[field] = bundle[field]
    entry["counts"] = {
        "parts": len({part["node_id"] for part in illustration["parts"]}),
        "sources": len(bundle["sources"]),
        "cited": sum(1 for claim in claims if claim["tier"] == "cited"),
        "probable": sum(1 for claim in claims if claim["tier"] == "probable"),
        "open_questions": len(bundle["gaps"]),
        "places": len(bundle["places"]),
    }
    entry["hero_labels"] = [labels[node_id] for node_id in bundle["hero_node_ids"]]
    entry["illustration_path"] = f"{bundle['id']}/{illustration['asset']}"
    return entry


def build_catalog(folders: list[Path]) -> list[dict[str, Any]]:
    """Every product folder's catalog entry, ordered by catalog number, then id."""
    entries = []
    for folder in folders:
        bundle = json.loads((folder / "bundle.json").read_text(encoding="utf-8"))
        entries.append(catalog_entry(bundle))
    return sorted(entries, key=lambda item: (item.get("number", 0), item["id"]))


def sync(source: Path, target: Path, require_products: bool) -> int:
    if target.exists():
        shutil.rmtree(target)
    target.mkdir(parents=True)

    index = source / INDEX_NAME
    if index.is_file():
        shutil.copy2(index, target / INDEX_NAME)
    else:
        print(f"sync_products: no {INDEX_NAME} in {source}", file=sys.stderr)

    folders = product_folders(source)
    if not folders:
        (target / CATALOG_NAME).write_text("[]\n", encoding="utf-8")
        print(f"sync_products: no product folders in {source} yet", file=sys.stderr)
        return 1 if require_products else 0

    try:
        catalog = build_catalog(folders)
    except (OSError, ValueError, KeyError, TypeError) as exc:
        print(f"sync_products: cannot build {CATALOG_NAME} from {source}: {exc}", file=sys.stderr)
        return 1
    (target / CATALOG_NAME).write_text(
        json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    for folder in folders:
        shutil.copytree(folder, target / folder.name, ignore=_ignore_unpublished)
    names = ", ".join(folder.name for folder in folders)
    print(f"sync_products: copied {len(folders)} product folder(s) ({names}) to {target}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--require-products",
        action="store_true",
        help="exit 1 when data/products has no product folder",
    )
    args = parser.parse_args(argv)
    return sync(SOURCE, TARGET, args.require_products)


if __name__ == "__main__":
    sys.exit(main())
