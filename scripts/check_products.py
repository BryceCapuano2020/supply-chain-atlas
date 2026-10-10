"""Checks the product catalogue layout that the bundle validator does not cover.

Each folder under data/products holds a bundle.json whose id matches the folder
name, and an illustration asset file beside it. data/products/index.json must
list each product folder exactly once and nothing else. Standard library only.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PRODUCTS = ROOT / "data" / "products"
INDEX = PRODUCTS / "index.json"


def rel(path: Path) -> str:
    return path.relative_to(ROOT).as_posix()


def load_json(path: Path, errors: list[str]) -> object | None:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        errors.append(f"{rel(path)}: cannot read JSON: {exc}")
        return None


def check_folder(folder: str, errors: list[str]) -> None:
    folder_path = PRODUCTS / folder
    bundle_path = folder_path / "bundle.json"
    if not bundle_path.is_file():
        errors.append(f"{rel(folder_path)}: no bundle.json")
        return
    bundle = load_json(bundle_path, errors)
    if not isinstance(bundle, dict):
        if bundle is not None:
            errors.append(f"{rel(bundle_path)}: top level must be a JSON object")
        return
    if bundle.get("id") != folder:
        errors.append(f"{rel(bundle_path)}: id {bundle.get('id')!r} does not match folder name {folder!r}")
    illustration = bundle.get("illustration")
    asset = illustration.get("asset") if isinstance(illustration, dict) else None
    if not isinstance(asset, str) or not asset or "/" in asset or "\\" in asset:
        errors.append(f"{rel(bundle_path)}: illustration.asset must be a plain file name")
        return
    if not (folder_path / asset).is_file():
        errors.append(f"{rel(bundle_path)}: illustration asset {asset!r} is not beside the bundle")


def check_index(folders: list[str], errors: list[str]) -> None:
    if not INDEX.is_file():
        errors.append(f"{rel(INDEX)} is missing")
        return
    index = load_json(INDEX, errors)
    if index is None:
        return
    if not isinstance(index, list):
        errors.append(f"{rel(INDEX)}: top level must be an array")
        return

    listed: list[str] = []
    for position, entry in enumerate(index):
        if not isinstance(entry, dict) or not isinstance(entry.get("id"), str):
            errors.append(f"{rel(INDEX)}[{position}]: entry needs a string id")
            continue
        listed.append(entry["id"])
        for key in ("title", "subtitle"):
            if not isinstance(entry.get(key), str):
                errors.append(f"{rel(INDEX)}[{position}]: {key} must be a string")

    for name in sorted({item for item in listed if listed.count(item) > 1}):
        errors.append(f"{rel(INDEX)}: lists {name!r} more than once")
    for name in sorted(set(folders) - set(listed)):
        errors.append(f"{rel(INDEX)}: does not list product folder {name!r}")
    for name in sorted(set(listed) - set(folders)):
        errors.append(f"{rel(INDEX)}: lists {name!r} but no such product folder exists")


def check() -> list[str]:
    errors: list[str] = []
    if not PRODUCTS.is_dir():
        return [f"{rel(PRODUCTS)} is missing"]

    folders = sorted(path.name for path in PRODUCTS.iterdir() if path.is_dir() and not path.name.startswith("."))
    if not folders:
        errors.append(f"{rel(PRODUCTS)} contains no product folders")

    for folder in folders:
        check_folder(folder, errors)
    check_index(folders, errors)
    return errors


def main() -> int:
    errors = check()
    for error in errors:
        print(f"error: {error}", file=sys.stderr)
    if errors:
        return 1
    print("product folders, index and illustration assets: ok")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
