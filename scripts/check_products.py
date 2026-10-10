"""Checks the product catalogue that the bundle validator does not cover.

Each folder under data/products holds a bundle.json whose id matches the folder name, and an
illustration SVG beside it. Every illustration.parts[].group_id must be the id of an SVG <g> in that
file, and the SVG viewBox must match illustration.view_box. The SVG may not contain script,
foreignObject, event-handler attributes or an href that points outside the file. data/products/
index.json must list each product folder exactly once and nothing else. JSON is read with a loader
that rejects duplicate keys. Standard library only.

Usage: python3 scripts/check_products.py [--products DIR]
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_PRODUCTS = ROOT / "data" / "products"
SVG_NS = "{http://www.w3.org/2000/svg}"
FORBIDDEN_ELEMENTS = frozenset({"script", "foreignobject"})
NUMBER_SEPARATORS = re.compile(r"[\s,]+")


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


def check_folder(folder: Path, errors: list[str]) -> None:
    bundle_path = folder / "bundle.json"
    if not bundle_path.is_file():
        errors.append(f"{rel(folder)}: no bundle.json")
        return
    bundle = load_json(bundle_path, errors)
    if not isinstance(bundle, dict):
        if bundle is not None:
            errors.append(f"{rel(bundle_path)}: top level must be a JSON object")
        return
    if bundle.get("id") != folder.name:
        errors.append(
            f"{rel(bundle_path)}: id {bundle.get('id')!r} does not match folder {folder.name!r}"
        )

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


def check_index(index_path: Path, folders: list[str], errors: list[str]) -> None:
    if not index_path.is_file():
        errors.append(f"{rel(index_path)} is missing")
        return
    index = load_json(index_path, errors)
    if index is None:
        return
    if not isinstance(index, list):
        errors.append(f"{rel(index_path)}: top level must be an array")
        return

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


def check(products: Path) -> list[str]:
    errors: list[str] = []
    if not products.is_dir():
        return [f"{rel(products)} is missing"]

    folders = sorted(
        path.name for path in products.iterdir() if path.is_dir() and not path.name.startswith(".")
    )
    if not folders:
        errors.append(f"{rel(products)} contains no product folders")

    for folder in folders:
        check_folder(products / folder, errors)
    check_index(products / "index.json", folders, errors)
    return errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--products", type=Path, default=DEFAULT_PRODUCTS, help="products directory to check"
    )
    args = parser.parse_args(argv)

    errors = check(args.products)
    for error in errors:
        print(f"error: {error}", file=sys.stderr)
    if errors:
        return 1
    print(f"product folders, index and illustrations: ok ({rel(args.products)})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
