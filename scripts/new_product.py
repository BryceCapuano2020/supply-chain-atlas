#!/usr/bin/env python3
"""Scaffold research/<id>/ for a new catalog item. It holds no findings, so it builds nothing.

The folder gets meta.json (number and category, with an empty summary that the author must write),
base.json (an empty schema 2.0 bundle with its required top-level arrays), chapters.json (no
findings files and no chapters), CHANGELOG.md (a first dated heading), findings/base-patches.json
(empty), findings/example.json.txt (a complete example that is not merged), findings/README.md and a
README that points at the contributing guide. The illustration template is copied to
data/products/<id>/illustration.svg. A folder there with no bundle.json is pending until the merge
writes one. An existing research folder or product is never overwritten. The merge refuses a
scaffold until its findings exist, so no bundle is ever built from empty content.
A number that another research folder or the published index already holds is refused, and so is
an id that a research folder already holds.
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
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[1]
TEMPLATE = REPO / "scripts" / "illustrations" / "template.svg"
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


EXAMPLE_FINDINGS = {
    "sources": [
        {
            "id": "example-maker",
            "title": "Example maker specification",
            "publisher": "Example Maker Co.",
            "url": "https://example.com/maker/spec",
            "kind": "manufacturer",
            "retrieved_at": "2026-10-10T03:00:00Z",
        }
    ],
    "snapshots": [
        {
            "id": "example-maker-spec",
            "source_id": "example-maker",
            "original_url": "https://example.com/maker/spec",
            "capture_method": "direct_http_capture",
            "retrieved_at": "2026-10-10T03:00:00Z",
            "content": "Material: molded plastic housing.",
            "sha256": "REPLACE_WITH_SHA256_OF_CONTENT",
            "raw_text_path": "research/example-item/raw/example-maker-0123456789abcdef.txt",
        }
    ],
    "nodes": [
        {
            "id": "example-part",
            "label": "Example part",
            "kind": "component",
            "category": "part",
            "chain_tier": 1,
            "claim_ids": ["example-part-spec", "example-part-listing"],
        }
    ],
    "claims": [
        {
            "id": "example-part-spec",
            "subject_id": "example-part",
            "predicate": "material",
            "value": "molded plastic",
            "statement": "The example maker's specification lists a molded plastic housing.",
            "status": "manufacturer_claim",
            "scope": "published_build",
            "tier": "cited",
            "citations": [
                {
                    "source_id": "example-maker",
                    "snapshot_id": "example-maker-spec",
                    "locator": "Specification table, Material row",
                    "quote": "Material: molded plastic housing.",
                }
            ],
            "premise_claim_ids": [],
            "conflicts_with": [],
        },
        {
            "id": "example-part-listing",
            "subject_id": "example-part",
            "predicate": "listed_as",
            "value": "part of the example item",
            "statement": "The example maker's specification lists this part on the item.",
            "status": "manufacturer_claim",
            "scope": "published_build",
            "tier": "cited",
            "citations": [
                {
                    "source_id": "example-maker",
                    "snapshot_id": "example-maker-spec",
                    "locator": "Specification table, Material row",
                    "quote": "Material: molded plastic housing.",
                }
            ],
            "premise_claim_ids": [],
            "conflicts_with": [],
        },
    ],
    "edges": [],
    "places": [],
    "processes": [],
    "gaps": [],
}


def example_findings_text() -> str:
    return json.dumps(EXAMPLE_FINDINGS, ensure_ascii=False, indent=2) + "\n"


FINDINGS_README = """# Findings

Each file named in `chapters.json` (`findings_files`) is merged into the bundle. Every file here
is JSON, and JSON has no comments, so the notes are in this file.

- `base-patches.json` (optional): changes to `base.json`, each with a reason. Empty is
  `{"patches": []}`.
  The merge reads no patch file when this one is missing.
- `example.json.txt`: a complete example, not merged (the `.txt` ending keeps it out). It holds one
  source, one snapshot, one node, two claims (each with `premise_claim_ids` and `conflicts_with`,
  which may be empty lists), and empty lists for the rest. Copy it, do not rename it to `.json`.
  Its snapshot's `sha256` is a placeholder: compute the real one with
  `printf '%s' "<content>" | shasum -a 256` (no trailing newline) and set it.
- Snapshot ids are unique across `base.json` and every findings file, so a snapshot id used in one
  findings file cannot be reused in another.
- `illustration.json` is written by the checker, not by hand:
  `python3 scripts/illustrations/check_illustration.py --write <id>`.

Keys a record may hold are listed in `docs/CONTRACT.md` (the record table). A key that is not in
that list is refused, so a misspelt key cannot drop data silently.
"""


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
    today = datetime.now(UTC).date().isoformat()
    changelog = (
        f"# Changelog: Field note {number:03d} ({title})\n\n"
        "The study's own changelog, in Keep a Changelog form. Each heading is a date, and the "
        "newest "
        "heading must be on or after the day of the bundle's `revised_at`. The first revision's "
        "entry "
        "is written when the study is first merged (docs/CONTRIBUTING.md, Each item's study).\n\n"
        f"## {today}\n\n"
        "- Scaffolded with `make new-product`. No findings are merged yet.\n"
    )
    readme = (
        f"# {title}\n\n"
        f"Research folder for `{item_id}`, catalog number {number}. It was scaffolded by "
        "`scripts/new_product.py` and holds no findings yet, so `scripts/merge_findings.py` "
        "refuses to build it.\n\n"
        "The steps, in order, are in "
        "[CONTRIBUTING.md](../../docs/CONTRIBUTING.md#adding-a-study).\n\n"
        "1. Write the summary and the lead claims in `meta.json`.\n"
        "2. Capture each source, then write the findings in `findings/` (see "
        "`findings/README.md`), "
        "and list them in `chapters.json` with 6 to 8 chapters.\n"
        f"3. Run `python3 -I scripts/merge_findings.py --product {item_id}`.\n\n"
        "## The shared registry\n\n"
        "Makers (companies, brands and retailers) and places are records in "
        "`data/registry/makers.json` and `data/registry/places.json`, with ids `mk-` and `pl-`. "
        "Add a record first when one is missing, and name it by id. An actor node names its maker "
        "with `registry_id`, a place names its record with `registry_id`, and a facility may name "
        "its place with `place_registry_id`. The merge fills each label, country and coordinate "
        "from "
        "the record. Only a one-off entity with no public record is marked "
        '`"registry": "local"` with a `registry_reason`.\n'
    )
    return {
        "meta.json": json.dumps(meta, ensure_ascii=False, indent=2) + "\n",
        "base.json": json.dumps(base, ensure_ascii=False, indent=2) + "\n",
        "chapters.json": json.dumps(chapters, ensure_ascii=False, indent=2) + "\n",
        "CHANGELOG.md": changelog,
        "README.md": readme,
        "findings/base-patches.json": '{\n  "patches": []\n}\n',
        "findings/example.json.txt": example_findings_text(),
        "findings/README.md": FINDINGS_README,
    }


def scaffold(root: Path, item_id: str, number: int, title: str, category: str) -> list[str]:
    """Create the folder and return the paths written, relative to the root. Refuses overwrites,
    and refuses an id or a number that another folder already uses. The illustration template is
    copied to data/products/<id>/illustration.svg, which holds no bundle until the merge writes one,
    so check_products.py treats that folder as pending."""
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
    product.mkdir(parents=True)
    drawing = product / "illustration.svg"
    drawing.write_text(TEMPLATE.read_text(encoding="utf-8"), encoding="utf-8", newline="\n")
    written.append(drawing.relative_to(root).as_posix())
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
        f"scaffolded research/{args.item_id}; next: fill meta.json, then findings "
        "(docs/CONTRIBUTING.md, Adding a study, steps 1 to 4)"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
