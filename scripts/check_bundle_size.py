#!/usr/bin/env python3
"""Check the gzip size of the built JavaScript against budgets.

Reads apps/web/dist/index.html to find the entry chunk (the module script) and the chunks it
preloads, then sums every JavaScript file in dist/assets. The entry set is the script plus its
modulepreload links, because the browser fetches those before the first paint. Every other chunk
is lazy. Sizes are gzip level 9 in KiB (1 KiB = 1024 bytes).

Exit status: 0 within budget, 1 over budget, 2 when the build output is missing.
"""

import argparse
import gzip
import sys
from html.parser import HTMLParser
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DIST = REPO_ROOT / "apps" / "web" / "dist"
# The budgets are set once, in the Makefile (ENTRY_BUDGET_KB and TOTAL_BUDGET_KB), which passes
# them on the command line. These defaults let the script run alone. They must equal the Makefile's
# values; packages/validator/tests/test_repo_scripts.py reads the Makefile and checks they agree.
DEFAULT_ENTRY_BUDGET_KB = 122
DEFAULT_TOTAL_BUDGET_KB = 444
EXIT_OK = 0
EXIT_OVER_BUDGET = 1
EXIT_MISSING_BUILD = 2


class _EntryReferences(HTMLParser):
    """Collects the module script and modulepreload hrefs from the built index.html."""

    def __init__(self) -> None:
        super().__init__()
        self.entry: list[str] = []
        self.preload: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = {name: value or "" for name, value in attrs}
        if tag == "script" and values.get("type") == "module" and values.get("src"):
            self.entry.append(values["src"])
        if tag == "link" and values.get("rel") == "modulepreload" and values.get("href"):
            self.preload.append(values["href"])


def _file_name(reference: str) -> str:
    """The bare file name of a built asset, whatever base path the reference carries."""
    return reference.split("?", 1)[0].rsplit("/", 1)[-1]


def gzip_size(path: Path) -> int:
    return len(gzip.compress(path.read_bytes(), compresslevel=9, mtime=0))


def _kib(size: int) -> float:
    return size / 1024


def measure(dist: Path) -> tuple[list[tuple[str, str, int, int]], int, int]:
    """Rows of (file, kind, raw bytes, gzip bytes), the entry gzip total and the overall total."""
    html = dist / "index.html"
    if not html.is_file():
        raise FileNotFoundError(f"{html} is missing; run the web build first")
    references = _EntryReferences()
    references.feed(html.read_text(encoding="utf-8"))

    assets = dist / "assets"
    eager_names = {_file_name(ref) for ref in references.entry + references.preload}
    entry_names = {_file_name(ref) for ref in references.entry}
    if not entry_names:
        raise ValueError(f"{html} has no module script")

    rows: list[tuple[str, str, int, int]] = []
    for path in sorted(assets.glob("*.js")):
        if path.name in entry_names:
            kind = "entry"
        elif path.name in eager_names:
            kind = "preload"
        else:
            kind = "lazy"
        rows.append((f"assets/{path.name}", kind, path.stat().st_size, gzip_size(path)))

    missing = sorted(eager_names - {path.name for path in assets.glob("*.js")})
    if missing:
        raise FileNotFoundError(f"index.html references missing assets: {', '.join(missing)}")

    entry_total = sum(gz for _, kind, _, gz in rows if kind in ("entry", "preload"))
    total = sum(gz for _, _, _, gz in rows)
    return rows, entry_total, total


def _print_table(rows: list[tuple[str, str, int, int]]) -> None:
    width = max([len("file")] + [len(file) for file, *_ in rows])
    print(f"{'file':<{width}}  {'kind':<8}  {'raw KiB':>9}  {'gzip KiB':>9}")
    for file, kind, raw, gz in rows:
        print(f"{file:<{width}}  {kind:<8}  {_kib(raw):>9.2f}  {_kib(gz):>9.2f}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dist", type=Path, default=DEFAULT_DIST, help="built app directory")
    parser.add_argument(
        "--entry-budget-kb",
        type=float,
        default=DEFAULT_ENTRY_BUDGET_KB,
        help="gzip budget for the entry chunk and its preloads (default %(default)s)",
    )
    parser.add_argument(
        "--total-budget-kb",
        type=float,
        default=DEFAULT_TOTAL_BUDGET_KB,
        help="gzip budget for all JavaScript (default %(default)s)",
    )
    args = parser.parse_args(argv)

    try:
        rows, entry_total, total = measure(args.dist)
    except (FileNotFoundError, ValueError) as exc:
        print(f"check_bundle_size: {exc}", file=sys.stderr)
        return EXIT_MISSING_BUILD

    _print_table(rows)
    entry_kib = _kib(entry_total)
    total_kib = _kib(total)
    entry_ok = entry_kib <= args.entry_budget_kb
    total_ok = total_kib <= args.total_budget_kb
    print()
    print(
        f"entry (script + preloads): {entry_kib:.2f} KiB gzip, "
        f"budget {args.entry_budget_kb:g} KiB: "
        f"{'ok' if entry_ok else 'OVER BUDGET'}"
    )
    print(
        f"total (all JavaScript):    {total_kib:.2f} KiB gzip, "
        f"budget {args.total_budget_kb:g} KiB: "
        f"{'ok' if total_ok else 'OVER BUDGET'}"
    )
    return EXIT_OK if entry_ok and total_ok else EXIT_OVER_BUDGET


if __name__ == "__main__":
    sys.exit(main())
