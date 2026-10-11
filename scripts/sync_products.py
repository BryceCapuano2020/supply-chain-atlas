#!/usr/bin/env python3
"""Copy data/products to apps/web/public/products (generated, gitignored).

Runs as predev and prebuild of the web app. The output is rebuilt from scratch so it always
matches data/products. index.json is copied even when no product folders exist yet, so the app
can report an empty catalogue instead of a missing file. Only .json and .svg files are copied from
product folders, and dot-files are skipped. Pass --require-products to exit 1 when no product
folder exists (for CI, where an empty catalogue is a mistake).

It also writes two generated files the app reads:

- catalog.json (minified): one entry per product with its index fields, the counts derived from the
  bundle, its hero part labels, the illustration path and view box, and the maker registry ids its
  nodes name. The counts split the statements into those about the object and the context ones.
- registry-index.json: for each maker and each place in data/registry, the items that name it, so a
  page can say how many studies a maker appears in.
"""

import argparse
import json
import shutil
import sys
from pathlib import Path
from typing import Any

# The catalogue check lives beside this script; search its folder with or without -I.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_products  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parent.parent
SOURCE = REPO_ROOT / "data" / "products"
TARGET = REPO_ROOT / "apps" / "web" / "public" / "products"
INDEX_NAME = "index.json"
CATALOG_NAME = "catalog.json"
REGISTRY_INDEX_NAME = "registry-index.json"
COPIED_SUFFIXES = frozenset({".json", ".svg"})
# The bundle fields a catalog entry repeats when the bundle has them (schema 2.1 items, and 2.0).
CATALOG_FIELDS = ("number", "category", "summary", "researched_at", "revised_at")
# Relationships that describe context, never supply (E3). They are not walked and not counted as
# part of the object.
CONTEXT_SUFFIXES = ("_context", "_context_only")


def product_folders(source: Path) -> list[Path]:
    """Folders with a bundle. A folder with no bundle.json is pending and is not built."""
    if not source.is_dir():
        return []
    return sorted(
        child
        for child in source.iterdir()
        if child.is_dir() and not child.name.startswith(".") and (child / "bundle.json").is_file()
    )


def _ignore_unpublished(directory: str, names: list[str]) -> set[str]:
    """copytree filter: skip dot-entries and files that are not .json or .svg. Keep directories."""
    ignored: set[str] = set()
    for name in names:
        is_dir = Path(directory, name).is_dir()
        if name.startswith(".") or (not is_dir and Path(name).suffix not in COPIED_SUFFIXES):
            ignored.add(name)
    return ignored


def _is_context(edge: dict[str, Any]) -> bool:
    return str(edge.get("relationship", "")).endswith(CONTEXT_SUFFIXES)


def object_nodes(bundle: dict[str, Any]) -> set[str]:
    """The nodes of the object: the hero parts and the product, joined by supply edges in either
    direction. A context edge is not walked (E3), so a company context node is not in the object."""
    neighbours: dict[str, set[str]] = {}
    for edge in bundle.get("edges", []):
        if _is_context(edge):
            continue
        source, target = edge["source"], edge["target"]
        neighbours.setdefault(source, set()).add(target)
        neighbours.setdefault(target, set()).add(source)
    seeds = set(bundle.get("hero_node_ids", [])) | {
        node["id"] for node in bundle.get("nodes", []) if node.get("kind") == "product"
    }
    found = set(seeds)
    queue = list(seeds)
    for current in queue:
        for other in neighbours.get(current, set()):
            if other not in found:
                found.add(other)
                queue.append(other)
    return found


def statement_counts(bundle: dict[str, Any]) -> dict[str, int]:
    """Cited and probable claims, split into statements about this object and context statements.

    A statement is about the object when it is not company-context scope and either its subject is
    in the object's supply chain (object_nodes) or a supply edge names it. Every other claim is a
    context statement. The tiers are not changed by the split.
    """
    in_object = object_nodes(bundle)
    supply_claims = {
        claim_id
        for edge in bundle.get("edges", [])
        if not _is_context(edge)
        for claim_id in edge["claim_ids"]
    }
    counts = {
        "object_cited": 0,
        "object_probable": 0,
        "context_cited": 0,
        "context_probable": 0,
    }
    for claim in bundle["claims"]:
        about_object = claim.get("scope") != "company_context" and (
            claim.get("subject_id") in in_object or claim.get("id") in supply_claims
        )
        group = "object" if about_object else "context"
        key = f"{group}_{claim.get('tier')}"
        counts[key] += 1
    return counts


def catalog_entry(bundle: dict[str, Any]) -> dict[str, Any]:
    """One catalog item: the index fields, the counts derived from the bundle, the hero labels, the
    illustration and the maker registry ids.

    `parts` counts the distinct nodes that have an illustration part. `cited` and `probable` count
    claims by tier, and `open_questions` counts the bundle's gaps. The statement counts split the
    claims into those about the object and the context ones (statement_counts). Sources count only
    records cited by a statement, so unused retained research captures do not inflate the catalog.
    """
    illustration = bundle["illustration"]
    labels = {node["id"]: node["label"] for node in bundle.get("nodes", [])}
    entry: dict[str, Any] = {
        "id": bundle["id"],
        "title": bundle["title"],
        "subtitle": bundle["subtitle"],
        "schema_version": bundle["schema_version"],
    }
    for field in CATALOG_FIELDS:
        if field in bundle:
            entry[field] = bundle[field]
    claims = bundle["claims"]
    cited_source_ids = {
        citation["source_id"] for claim in claims for citation in claim.get("citations", [])
    }
    counts: dict[str, int] = {
        "parts": len({part["node_id"] for part in illustration["parts"]}),
        "sources": sum(source["id"] in cited_source_ids for source in bundle["sources"]),
        "cited": sum(1 for claim in claims if claim["tier"] == "cited"),
        "probable": sum(1 for claim in claims if claim["tier"] == "probable"),
        "open_questions": len(bundle["gaps"]),
        "places": len(bundle["places"]),
    }
    counts.update(statement_counts(bundle))
    entry["counts"] = counts
    entry["hero_labels"] = [labels[node_id] for node_id in bundle["hero_node_ids"]]
    entry["illustration_path"] = f"{bundle['id']}/{illustration['asset']}"
    entry["illustration_view_box"] = illustration["view_box"]
    entry["maker_registry_ids"] = sorted(
        {node["registry_id"] for node in bundle.get("nodes", []) if "registry_id" in node}
    )
    return entry


def build_catalog(folders: list[Path]) -> list[dict[str, Any]]:
    """Every product folder's catalog entry, ordered by catalog number, then id."""
    entries = []
    for folder in folders:
        bundle = json.loads((folder / "bundle.json").read_text(encoding="utf-8"))
        entries.append(catalog_entry(bundle))
    return sorted(entries, key=lambda item: (item.get("number", 0), item["id"]))


def registry_index(
    bundles: list[dict[str, Any]], makers: list[str], places: list[str]
) -> dict[str, Any]:
    """For each maker and place id, the sorted ids of the items that name it. A record that no item
    names has an empty list (check_products warns about it)."""
    maker_items: dict[str, set[str]] = {maker: set() for maker in makers}
    place_items: dict[str, set[str]] = {place: set() for place in places}
    for bundle in bundles:
        for node in bundle.get("nodes", []):
            if node.get("registry_id") in maker_items:
                maker_items[node["registry_id"]].add(bundle["id"])
            if node.get("place_registry_id") in place_items:
                place_items[node["place_registry_id"]].add(bundle["id"])
        for place in bundle.get("places", []):
            if place.get("registry_id") in place_items:
                place_items[place["registry_id"]].add(bundle["id"])
    return {
        "makers": {key: sorted(maker_items[key]) for key in sorted(maker_items)},
        "places": {key: sorted(place_items[key]) for key in sorted(place_items)},
    }


def _registry_ids(path: Path) -> list[str]:
    """The ids of one registry file, data/registry/makers.json or places.json, or none if absent."""
    if not path.is_file():
        return []
    records = json.loads(path.read_text(encoding="utf-8"))
    return [record["id"] for record in records if isinstance(record, dict) and "id" in record]


def sync(source: Path, target: Path, require_products: bool) -> int:
    """Copy the catalogue. The catalogue check runs first, so an index that disagrees with the
    folders (a bundle copied in without its index row, or a row with no folder) stops the build."""
    errors = check_products.check(source) if product_folders(source) else []
    if errors:
        for error in errors:
            print(f"sync_products: {error}", file=sys.stderr)
        print(
            "sync_products: fix the catalogue (scripts/check_products.py lists each problem), "
            "then build again",
            file=sys.stderr,
        )
        return 1
    if target.exists():
        shutil.rmtree(target)
    target.mkdir(parents=True)

    index = source / INDEX_NAME
    if index.is_file():
        shutil.copy2(index, target / INDEX_NAME)
    else:
        print(f"sync_products: no {INDEX_NAME} in {source}", file=sys.stderr)

    folders = product_folders(source)
    registry = source.parent / "registry"
    makers = _registry_ids(registry / "makers.json")
    places = _registry_ids(registry / "places.json")
    if not folders:
        (target / CATALOG_NAME).write_text("[]\n", encoding="utf-8")
        (target / REGISTRY_INDEX_NAME).write_text(
            json.dumps(registry_index([], makers, places), separators=(",", ":")) + "\n",
            encoding="utf-8",
        )
        print(f"sync_products: no product folders in {source} yet", file=sys.stderr)
        return 1 if require_products else 0

    try:
        catalog = build_catalog(folders)
        bundles = [
            json.loads((folder / "bundle.json").read_text(encoding="utf-8")) for folder in folders
        ]
    except (OSError, ValueError, KeyError, TypeError) as exc:
        print(f"sync_products: cannot build {CATALOG_NAME} from {source}: {exc}", file=sys.stderr)
        return 1
    (target / CATALOG_NAME).write_text(
        json.dumps(catalog, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    index_doc = registry_index(bundles, makers, places)
    (target / REGISTRY_INDEX_NAME).write_text(
        json.dumps(index_doc, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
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
