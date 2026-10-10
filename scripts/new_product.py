#!/usr/bin/env python3
"""Scaffold research/<id>/ for a new catalog item. It holds no findings, so it builds nothing.

The folder gets meta.json (number and category, with an empty summary that the author must write),
base.json (an empty schema 2.0 bundle with its required top-level arrays), chapters.json (no
findings files and no chapters), findings/ (kept by a .gitkeep) and a README that points at the
contributing guide. Nothing is written under data/products. An existing research folder or product
is never overwritten. The merge refuses a scaffold until its findings exist, so no bundle is ever
built from empty content.

A number that another research folder or the published index already holds is refused, and so is
an id that a research folder already holds. The scaffold README explains the shared registry
(data/registry): makers and places are added there, and a study names them by id.

Usage (from the repository root):
  python3 -I scripts/new_product.py --id ID --number N --title "TITLE" --category "CATEGORY"
  make new-product ID=ID NUMBER=N TITLE="TITLE" CATEGORY="CATEGORY"
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[1]
ID_PATTERN = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,127}")
CATEGORY_MAX = 40
TOP_ARRAYS = (
    "hero_node_ids",
    "sources",
    "snapshots",
    "nodes",
    "claims",
    "edges",
    "places",
    "processes",
    "routes",
    "chapters",
    "gaps",
)


def has_letter_or_digit(text: str) -> bool:
    return any(
        unicodedata.category(ch)[0] == "L" or unicodedata.category(ch) == "Nd" for ch in text
    )


def check_arguments(item_id: str, number: int, title: str, category: str) -> list[str]:
    """Every reason the arguments cannot start a folder, in the order they are checked."""
    problems: list[str] = []
    if ID_PATTERN.fullmatch(item_id) is None:
        problems.append(
            f"--id {item_id!r} must be 1 to 128 letters, digits, '_' or '-', starting with a "
            "letter or digit"
        )
    if number < 1:
        problems.append(f"--number must be a positive integer, got {number}")
    if not has_letter_or_digit(title):
        problems.append("--title must contain at least one letter or digit")
    if not 1 <= len(category) <= CATEGORY_MAX or not has_letter_or_digit(category):
        problems.append(
            f"--category must hold 1 to {CATEGORY_MAX} characters with a letter or digit"
        )
    return problems


def taken_numbers(root: Path) -> dict[int, str]:
    """Catalog numbers already in use, each with the folder that holds it: every research folder's
    meta.json, and the index. A number is unique across the catalogue (m17)."""
    taken: dict[int, str] = {}
    for meta in sorted((root / "research").glob("*/meta.json")):
        try:
            number = json.loads(meta.read_text(encoding="utf-8")).get("number")
        except (OSError, ValueError, AttributeError):
            continue
        if isinstance(number, int) and not isinstance(number, bool):
            taken.setdefault(number, f"research/{meta.parent.name}")
    index = root / "data" / "products" / "index.json"
    if index.is_file():
        try:
            entries = json.loads(index.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            entries = []
        for entry in entries if isinstance(entries, list) else []:
            number = entry.get("number") if isinstance(entry, dict) else None
            if isinstance(number, int) and not isinstance(number, bool):
                taken.setdefault(number, f"data/products/{entry.get('id')}")
    return taken


def scaffold_files(item_id: str, number: int, title: str, category: str) -> dict[str, str]:
    """The text of each file in the new research folder, keyed by path relative to it."""
    meta: dict[str, Any] = {"number": number, "category": category, "summary": ""}
    base: dict[str, Any] = {
        "schema_version": "2.0",
        "id": item_id,
        "title": title,
        "subtitle": "",
        "product_scope": "",
        **{name: [] for name in TOP_ARRAYS},
    }
    chapters: dict[str, Any] = {"findings_files": [], "chapters": []}
    readme = (
        f"# {title}\n\n"
        f"Research folder for `{item_id}`, catalog number {number}. It was scaffolded by "
        "`scripts/new_product.py` and holds no findings yet, so `scripts/merge_findings.py` "
        "refuses to build it.\n\n"
        "The steps, in order, are in "
        "[CONTRIBUTING.md](../../docs/CONTRIBUTING.md#adding-a-product) "
        "and [research/README.md](../README.md):\n\n"
        "1. Write the summary and the lead claims in `meta.json`.\n"
        "2. Add the findings files, list them in `chapters.json`, and add 6 to 8 chapters.\n"
        f"3. Run `python3 -I scripts/merge_findings.py --product {item_id}`.\n\n"
        "## The shared registry\n\n"
        "Makers (companies, brands and retailers) and places are records in "
        "`data/registry/makers.json` and `data/registry/places.json`, with ids `mk-` and `pl-`. "
        "An actor node names its maker with `registry_id`, a place names its record with "
        "`registry_id`, and a facility may name its place with `place_registry_id`. The merge "
        "fills each label, country and coordinate from the record, so two studies cannot disagree. "
        "A new maker or place is added to the registry first, with one record for each. An actor "
        'or place with no record is marked `"registry": "local"` with a `registry_reason`.\n'
    )
    return {
        "meta.json": json.dumps(meta, ensure_ascii=False, indent=2) + "\n",
        "base.json": json.dumps(base, ensure_ascii=False, indent=2) + "\n",
        "chapters.json": json.dumps(chapters, ensure_ascii=False, indent=2) + "\n",
        "README.md": readme,
        "findings/.gitkeep": "",
    }


def scaffold(root: Path, item_id: str, number: int, title: str, category: str) -> list[str]:
    """Create the folder and return the paths written, relative to the root. Refuses overwrites,
    and refuses an id or a number that another folder already uses."""
    research = root / "research" / item_id
    product = root / "data" / "products" / item_id
    if research.exists():
        raise FileExistsError(f"research/{item_id} already exists; a scaffold never overwrites it")
    if product.exists():
        raise FileExistsError(f"data/products/{item_id} already exists; choose another id")
    holder = taken_numbers(root).get(number)
    if holder is not None:
        raise FileExistsError(
            f"number {number} is already used by {holder}; each item needs its own catalog number"
        )
    files = scaffold_files(item_id, number, title, category)
    written: list[str] = []
    research.mkdir(parents=True)
    for name, text in files.items():
        path = research / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8", newline="\n")
        written.append(path.relative_to(root).as_posix())
    return written


def main(argv: list[str] | None = None, root: Path = REPO) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else "")
    parser.add_argument("--id", required=True, dest="item_id", help="the item id, also its folder")
    parser.add_argument("--number", required=True, type=int, help="the catalog number, unique")
    parser.add_argument("--title", required=True, help="the item title")
    parser.add_argument("--category", required=True, help="the kind of object, 1 to 40 characters")
    args = parser.parse_args(argv)

    problems = check_arguments(args.item_id, args.number, args.title, args.category)
    if problems:
        for problem in problems:
            print(f"new_product: {problem}", file=sys.stderr)
        return 2
    try:
        written = scaffold(root, args.item_id, args.number, args.title, args.category)
    except FileExistsError as exc:
        print(f"new_product: {exc}", file=sys.stderr)
        return 1
    for path in written:
        print(f"created {path}")
    print(
        f"scaffolded research/{args.item_id}; add its findings before merging "
        "(docs/CONTRIBUTING.md, Adding a product)"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
