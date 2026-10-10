#!/usr/bin/env python3
"""Copy data/products to apps/web/public/products (generated, gitignored).

Runs as predev and prebuild of the web app. The output is rebuilt from scratch so it always
matches data/products. index.json is copied even when no product folders exist yet, so the app
can report an empty catalogue instead of a missing file. Only .json and .svg files are copied from
product folders, and dot-files are skipped. Pass --require-products to exit 1 when no product
folder exists (for CI, where an empty catalogue is a mistake).
"""

import argparse
import shutil
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SOURCE = REPO_ROOT / "data" / "products"
TARGET = REPO_ROOT / "apps" / "web" / "public" / "products"
INDEX_NAME = "index.json"
COPIED_SUFFIXES = frozenset({".json", ".svg"})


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
        print(f"sync_products: no product folders in {source} yet", file=sys.stderr)
        return 1 if require_products else 0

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
