"""Checks the product catalogue that the bundle validator does not cover.

Each folder under data/products holds a bundle.json whose id matches the folder name, and an
illustration SVG beside it. Every illustration.parts[].group_id must be the id of an SVG <g> in that
file, and the SVG viewBox must match illustration.view_box. The SVG may not contain script,
foreignObject, event-handler attributes or an href that points outside the file. data/products/
index.json must list each product folder exactly once and nothing else. Across the catalogue each
bundle's number is a positive integer used by one item only, and each index entry repeats its
bundle's mirrored fields (title, subtitle, number, category, summary, researched_at, revised_at)
exactly. A research folder with no data/products folder yet (a scaffold) is not checked here, and a
data/products folder with no bundle.json is pending (a scaffold holds its illustration template
only): the catalogue lists only what has been built. JSON is read with a loader that rejects
duplicate keys.

The shared registry (data/registry, contract 2.2) is checked across the catalogue by
scv_validator.registry: every registry id a bundle names exists, and its label, country,
coordinates and precision agree with the record. A record no bundle names is a warning. The
registry rules are in that module, so this script runs in the validator's environment
(`uv run --project packages/validator python scripts/check_products.py`, as `make validate-data`
does).

Usage: python3 scripts/check_products.py [--products DIR]
"""

from __future__ import annotations

import argparse
import importlib
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from types import ModuleType
from typing import Any

# The registry rules are in the validator package, which has no dependency. Its source is put on the
# path here, so this script runs under plain python3 from a checkout, or from the staged tree the
# pre-commit hook builds, as well as under uv.
VALIDATOR_SOURCE = Path(__file__).resolve().parent.parent / "packages" / "validator" / "src"


def _registry_rules() -> ModuleType:
    if str(VALIDATOR_SOURCE) not in sys.path:
        sys.path.insert(0, str(VALIDATOR_SOURCE))
    return importlib.import_module("scv_validator.registry")


ROOT = Path(__file__).resolve().parent.parent
DEFAULT_PRODUCTS = ROOT / "data" / "products"
SVG_NS = "{http://www.w3.org/2000/svg}"
FORBIDDEN_ELEMENTS = frozenset({"script", "foreignobject"})
NUMBER_SEPARATORS = re.compile(r"[\s,]+")
# Index fields that must equal the bundle's own, when the bundle holds them.
MIRRORED_FIELDS = (
    "title",
    "subtitle",
    "number",
    "category",
    "summary",
    "researched_at",
    "revised_at",
)


def rel(path: Path) -> str:
    try:
        return path.resolve().relative_to(ROOT).as_posix()
    except ValueError:
        return path.as_posix()


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def reject_duplicate_keys(pairs: list[tuple[str, object]]) -> dict[str, object]:
    result: dict[str, object] = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"duplicate key {key!r}")
        result[key] = value
    return result


def load_json(path: Path, errors: list[str]) -> object | None:
    try:
        text = path.read_text(encoding="utf-8")
        value: object = json.loads(text, object_pairs_hook=reject_duplicate_keys)
        return value
    except (OSError, UnicodeDecodeError, ValueError) as exc:
        errors.append(f"{rel(path)}: cannot read JSON: {exc}")
        return None


def pair_of_numbers(value: object) -> tuple[float, float] | None:
    if (
        isinstance(value, list)
        and len(value) == 2
        and all(isinstance(item, (int, float)) and not isinstance(item, bool) for item in value)
    ):
        return float(value[0]), float(value[1])
    return None


def inspect_svg(svg: Path, view_box: object, errors: list[str]) -> set[str] | None:
    """Return the ids of the SVG <g> elements, or None when the file cannot be used."""
    try:
        root = ET.parse(svg).getroot()
    except (OSError, ET.ParseError) as exc:
        errors.append(f"{rel(svg)}: cannot parse SVG: {exc}")
        return None
    if root.tag != f"{SVG_NS}svg":
        errors.append(f"{rel(svg)}: root element must be <svg> in the SVG namespace")
        return None

    groups: set[str] = set()
    for element in root.iter():
        name = local_name(element.tag)
        if name.lower() in FORBIDDEN_ELEMENTS:
            errors.append(f"{rel(svg)}: contains <{name}>, which is not allowed in an illustration")
        element_id = element.get("id")
        if element.tag == f"{SVG_NS}g" and element_id is not None:
            groups.add(element_id)
        for attribute, value in element.attrib.items():
            attribute_name = local_name(attribute)
            if attribute_name.lower().startswith("on"):
                errors.append(
                    f"{rel(svg)}: attribute {attribute_name!r} is an event handler, not allowed"
                )
            if attribute_name == "href" and not value.startswith("#"):
                errors.append(f"{rel(svg)}: href {value!r} points outside this file")

    expected = pair_of_numbers(view_box)
    if expected is None:
        errors.append(f"{rel(svg)}: illustration.view_box must be two numbers")
        return groups
    values = NUMBER_SEPARATORS.split((root.get("viewBox") or "").strip())
    if len(values) != 4:
        errors.append(f"{rel(svg)}: viewBox must have four numbers")
        return groups
    try:
        actual = (float(values[2]), float(values[3]))
    except ValueError:
        errors.append(f"{rel(svg)}: viewBox width and height must be numbers")
        return groups
    if actual != expected:
        errors.append(
            f"{rel(svg)}: viewBox is {actual[0]:g} x {actual[1]:g} "
            f"but illustration.view_box is {expected[0]:g} x {expected[1]:g}"
        )
    return groups


def check_folder(folder: Path, errors: list[str]) -> dict[str, object] | None:
    """Checks one product folder and returns its bundle when it is a JSON object, else None."""
    bundle_path = folder / "bundle.json"
    if not bundle_path.is_file():
        errors.append(f"{rel(folder)}: no bundle.json")
        return None
    bundle = load_json(bundle_path, errors)
    if not isinstance(bundle, dict):
        if bundle is not None:
            errors.append(f"{rel(bundle_path)}: top level must be a JSON object")
        return None
    if bundle.get("id") != folder.name:
        errors.append(
            f"{rel(bundle_path)}: id {bundle.get('id')!r} does not match folder {folder.name!r}"
        )
    check_illustration(folder, bundle, bundle_path, errors)
    return bundle


def check_illustration(
    folder: Path, bundle: dict[str, object], bundle_path: Path, errors: list[str]
) -> None:
    illustration = bundle.get("illustration")
    if not isinstance(illustration, dict):
        errors.append(f"{rel(bundle_path)}: illustration must be an object")
        return
    asset = illustration.get("asset")
    if not isinstance(asset, str) or not asset or "/" in asset or "\\" in asset:
        errors.append(f"{rel(bundle_path)}: illustration.asset must be a plain file name")
        return
    svg = folder / asset
    if not svg.is_file():
        errors.append(f"{rel(bundle_path)}: illustration asset {asset!r} is not beside the bundle")
        return

    groups = inspect_svg(svg, illustration.get("view_box"), errors)
    parts = illustration.get("parts")
    if groups is None:
        return
    if not isinstance(parts, list):
        errors.append(f"{rel(bundle_path)}: illustration.parts must be a list")
        return
    for position, part in enumerate(parts):
        group_id = part.get("group_id") if isinstance(part, dict) else None
        if not isinstance(group_id, str) or group_id not in groups:
            errors.append(
                f"{rel(bundle_path)}: illustration.parts[{position}].group_id {group_id!r} "
                f"is not the id of an SVG <g> in {asset}"
            )


def check_index(index_path: Path, folders: list[str], errors: list[str]) -> list[object] | None:
    """Checks the index's shape and its folder list. Returns its entries when they can be read."""
    if not index_path.is_file():
        errors.append(f"{rel(index_path)} is missing")
        return None
    index = load_json(index_path, errors)
    if index is None:
        return None
    if not isinstance(index, list):
        errors.append(f"{rel(index_path)}: top level must be an array")
        return None

    listed: list[str] = []
    for position, entry in enumerate(index):
        if not isinstance(entry, dict) or not isinstance(entry.get("id"), str):
            errors.append(f"{rel(index_path)}[{position}]: entry needs a string id")
            continue
        listed.append(entry["id"])
        for key in ("title", "subtitle"):
            if not isinstance(entry.get(key), str):
                errors.append(f"{rel(index_path)}[{position}]: {key} must be a string")

    for name in sorted({item for item in listed if listed.count(item) > 1}):
        errors.append(f"{rel(index_path)}: lists {name!r} more than once")
    for name in sorted(set(folders) - set(listed)):
        errors.append(f"{rel(index_path)}: does not list product folder {name!r}")
    for name in sorted(set(listed) - set(folders)):
        errors.append(f"{rel(index_path)}: lists {name!r} but no such product folder exists")
    return list(index)


NUMBER_MAX = 9999


def check_numbers(bundles: dict[str, dict[str, object]], errors: list[str]) -> None:
    """Each catalog number is a positive integer of at most 9999, and only one item carries it."""
    owners: dict[int, list[str]] = {}
    for folder, bundle in sorted(bundles.items()):
        number = bundle.get("number")
        if number is None:
            continue
        if not isinstance(number, int) or isinstance(number, bool) or not 1 <= number <= NUMBER_MAX:
            errors.append(
                f"{folder}: number must be a positive integer, at most {NUMBER_MAX}, "
                f"found {number!r}"
            )
            continue
        owners.setdefault(number, []).append(folder)
    for number, folders in sorted(owners.items()):
        if len(folders) > 1:
            errors.append(
                f"number {number} is used by {', '.join(folders)}; each item needs its own"
            )


def check_mirror(
    index_path: Path,
    entries: list[object],
    bundles: dict[str, dict[str, object]],
    errors: list[str],
) -> None:
    """Each index entry repeats its bundle's mirrored fields exactly, and holds no others."""
    by_id = {
        entry["id"]: entry
        for entry in entries
        if isinstance(entry, dict) and isinstance(entry.get("id"), str)
    }
    for folder, bundle in sorted(bundles.items()):
        entry = by_id.get(folder)
        if entry is None:
            continue
        for key in MIRRORED_FIELDS:
            if entry.get(key) != bundle.get(key):
                errors.append(
                    f"{rel(index_path)}: {folder}.{key} is {entry.get(key)!r} but its bundle "
                    f"has {bundle.get(key)!r}; regenerate with scripts/merge_findings.py"
                )


def load_registry_document(path: Path, errors: list[str]) -> object:
    """The registry file as read, or an empty list when it is absent (no record is then valid)."""
    if not path.is_file():
        return []
    return load_json(path, errors)


def check_registry(
    products: Path, bundles: dict[str, dict[str, object]], errors: list[str]
) -> list[Any]:
    """Cross-catalogue registry checks. Errors are appended to `errors`; warnings are returned."""
    registry_dir = products.parent / "registry"
    makers = load_registry_document(registry_dir / "makers.json", errors)
    places = load_registry_document(registry_dir / "places.json", errors)
    findings = _registry_rules().check_catalogue(bundles, makers, places)
    for finding in findings.as_list():
        errors.append(f"{finding['path']}: {finding['code']}: {finding['message']}")
    warnings: list[Any] = findings.warnings()
    return warnings


def check(products: Path) -> list[str]:
    errors, _ = check_with_warnings(products)
    return errors


def check_with_warnings(products: Path) -> tuple[list[str], list[Any]]:
    errors: list[str] = []
    if not products.is_dir():
        return [f"{rel(products)} is missing"], []

    folders = sorted(
        path.name
        for path in products.iterdir()
        if path.is_dir() and not path.name.startswith(".") and (path / "bundle.json").is_file()
    )
    if not folders:
        errors.append(f"{rel(products)} contains no product folders")

    bundles: dict[str, dict[str, object]] = {}
    for folder in folders:
        bundle = check_folder(products / folder, errors)
        if bundle is not None:
            bundles[folder] = bundle
    index_path = products / "index.json"
    entries = check_index(index_path, folders, errors)
    if entries is not None:
        check_mirror(index_path, entries, bundles, errors)
    check_numbers(bundles, errors)
    warnings = check_registry(products, bundles, errors)
    return errors, warnings


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--products", type=Path, default=DEFAULT_PRODUCTS, help="products directory to check"
    )
    args = parser.parse_args(argv)

    errors, warnings = check_with_warnings(args.products)
    for warning in warnings:
        print(f"warning: {warning['path']}: {warning['code']}: {warning['message']}")
    for error in errors:
        print(f"error: {error}", file=sys.stderr)
    if errors:
        return 1
    print(f"product folders, index and illustrations: ok ({rel(args.products)})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
