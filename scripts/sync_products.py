#!/usr/bin/env python3
"""Copy data/products/** to apps/web/public/products/ (generated, gitignored).

Runs as predev/prebuild of the web app. Stale output is removed first so the
published set always matches data/products. Exits 0 when no product folders exist yet.
"""

import shutil
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SOURCE = REPO_ROOT / "data" / "products"
TARGET = REPO_ROOT / "apps" / "web" / "public" / "products"
IGNORED_NAMES = shutil.ignore_patterns(".DS_Store")


def product_folders(source: Path) -> list[Path]:
    if not source.is_dir():
        return []
    return sorted(
        child for child in source.iterdir() if child.is_dir() and not child.name.startswith(".")
    )


def main() -> int:
    if TARGET.exists():
        shutil.rmtree(TARGET)

    folders = product_folders(SOURCE)
    if not folders:
        print(f"sync_products: no product folders in {SOURCE} yet; nothing copied")
        return 0

    TARGET.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(SOURCE, TARGET, ignore=IGNORED_NAMES)
    names = ", ".join(folder.name for folder in folders)
    print(f"sync_products: copied {len(folders)} product folder(s) ({names}) to {TARGET}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
