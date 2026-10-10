#!/usr/bin/env python3
"""Check that README.md and docs/*.md name only paths and make targets that exist.

Stdlib only. Checked: backticked repository paths (a token with a slash, a known file extension or
a leading dot), markdown link targets, and the `make <target>` commands in code spans and fenced
command lines. A path passes when it exists, when it is relative to the document that names it, or
when git ignores it, which covers generated output such as dist/ that a fresh clone does not have.
A bare file name must exist somewhere in the repository. Not checked: URLs, globs, placeholders
(<id>, OWNER/REPO), absolute routes, and every line of a fenced block preceded by the line
`<!-- docs-check: ignore -->`.
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
IGNORE_MARKER = "<!-- docs-check: ignore -->"
KNOWN_SUFFIXES = frozenset(
    {
        ".md",
        ".py",
        ".json",
        ".jsonl",
        ".yml",
        ".yaml",
        ".ts",
        ".tsx",
        ".js",
        ".mjs",
        ".cjs",
        ".css",
        ".html",
        ".svg",
        ".toml",
        ".lock",
        ".sh",
        ".txt",
        ".csv",
    }
)
SKIPPED_DIRS = frozenset({".git", "node_modules", "__pycache__", ".venv"})
SPAN_RE = re.compile(r"`([^`\n]+)`")
LINK_RE = re.compile(r"\[[^\]\n]*\]\(([^)\s]+)\)")
TARGET_RE = re.compile(r"^[a-z][a-z0-9-]*$")
PATH_RE = re.compile(r"^[A-Za-z0-9._][A-Za-z0-9._+@-]*(?:/[A-Za-z0-9._+@-]+)*/?$")
MAKE_LINE_RE = re.compile(r"^\s*(?:\$\s+)?make(?:\s+(.*))?$")
MAKE_SPAN_RE = re.compile(r"^make(?:\s+(.*))?$")
NON_PATH_CHARS = frozenset("*?{}<>[]|=:$\\'\"~")


@dataclass
class Report:
    problems: list[str] = field(default_factory=list)
    paths: int = 0
    targets: int = 0


def makefile_targets(makefile: Path) -> frozenset[str]:
    targets: set[str] = set()
    for line in makefile.read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Za-z][A-Za-z0-9_.-]*)\s*:(?!=)", line)
        if match:
            targets.add(match.group(1))
    phony = re.search(r"^\.PHONY:(.*(?:\\\n.*)*)", makefile.read_text(encoding="utf-8"), re.M)
    if phony:
        targets.update(phony.group(1).replace("\\", " ").split())
    return frozenset(targets)


def repository_names(root: Path) -> frozenset[str]:
    names: set[str] = set()
    for _, dirs, files in os.walk(root):
        dirs[:] = [name for name in dirs if name not in SKIPPED_DIRS]
        names.update(dirs)
        names.update(files)
    return frozenset(names)


def git_ignores(root: Path, path: str) -> bool:
    try:
        result = subprocess.run(
            ["git", "check-ignore", "-q", "--no-index", "--", path],
            cwd=root,
            capture_output=True,
            check=False,
        )
    except FileNotFoundError:
        return False
    return result.returncode == 0


def make_targets_in(words: Iterable[str]) -> Iterator[str]:
    for word in words:
        if word.startswith("#") or not TARGET_RE.match(word):
            return
        yield word


def path_candidate(token: str) -> str | None:
    """The repository path a token names, or None when the token is not a path to check."""
    candidate = token.split("#", 1)[0]
    if not candidate or candidate in {".", "..", "./"} or "..." in candidate:
        return None
    if "://" in candidate or candidate.startswith(("/", "mailto:")):
        return None
    if any(char in NON_PATH_CHARS for char in candidate) or not PATH_RE.match(candidate):
        return None
    bare = candidate.rstrip("/")
    looks_like_path = "/" in bare or bare.startswith(".") or Path(bare).suffix in KNOWN_SUFFIXES
    if not looks_like_path:
        return None
    # A segment in capitals is a placeholder such as OWNER/REPO in a command template, not a path.
    if any(segment.isupper() for segment in bare.split("/")[:-1]):
        return None
    return candidate


class Checker:
    def __init__(self, root: Path, targets: frozenset[str]) -> None:
        self.root = root
        self.targets = targets
        self.names = repository_names(root)
        self._ignored: dict[str, bool] = {}

    def _ignored_by_git(self, path: str) -> bool:
        if path not in self._ignored:
            self._ignored[path] = git_ignores(self.root, path)
        return self._ignored[path]

    def path_resolves(self, candidate: str, doc: Path) -> bool:
        bare = candidate.rstrip("/")
        if "/" not in bare and not bare.startswith("."):
            return bare in self.names or (doc.parent / bare).exists()
        return (
            (self.root / bare).exists()
            or (doc.parent / bare).exists()
            or self._ignored_by_git(candidate)
        )

    def check_path(self, token: str, doc: Path, line: int, report: Report) -> None:
        candidate = path_candidate(token)
        if candidate is None:
            return
        report.paths += 1
        if not self.path_resolves(candidate, doc):
            report.problems.append(f"{self.where(doc, line)}: path not found: {candidate}")

    def check_make(self, words: Iterable[str], doc: Path, line: int, report: Report) -> None:
        for target in make_targets_in(words):
            report.targets += 1
            if target not in self.targets:
                report.problems.append(
                    f"{self.where(doc, line)}: make target not defined in the Makefile: {target}"
                )

    def check_link(self, target: str, doc: Path, line: int, report: Report) -> None:
        bare = target.split("#", 1)[0]
        if not bare or "://" in bare or bare.startswith(("mailto:", "#")):
            return
        report.paths += 1
        if not (doc.parent / bare).exists():
            report.problems.append(f"{self.where(doc, line)}: link target not found: {bare}")

    def where(self, doc: Path, line: int) -> str:
        return f"{doc.relative_to(self.root)}:{line}"

    def scan(self, doc: Path, report: Report) -> None:
        in_fence = False
        fence_ignored = False
        ignore_next_fence = False
        for number, line in enumerate(doc.read_text(encoding="utf-8").splitlines(), 1):
            stripped = line.strip()
            if in_fence:
                if stripped.startswith("```"):
                    in_fence = False
                elif not fence_ignored:
                    self.scan_fence_line(line, doc, number, report)
                continue
            if stripped.startswith("```"):
                in_fence = True
                fence_ignored = ignore_next_fence
                ignore_next_fence = False
                continue
            if stripped == IGNORE_MARKER:
                ignore_next_fence = True
                continue
            if stripped:
                ignore_next_fence = False
            self.scan_prose_line(line, doc, number, report)

    def scan_fence_line(self, line: str, doc: Path, number: int, report: Report) -> None:
        make_match = MAKE_LINE_RE.match(line)
        if make_match and make_match.group(1):
            self.check_make(make_match.group(1).split(), doc, number, report)
        for word in line.split():
            self.check_path(word.strip("'\",;()`").rstrip(".,;:"), doc, number, report)

    def scan_prose_line(self, line: str, doc: Path, number: int, report: Report) -> None:
        for match in SPAN_RE.finditer(line):
            span = match.group(1).strip()
            make_match = MAKE_SPAN_RE.match(span)
            if make_match:
                self.check_make((make_match.group(1) or "").split(), doc, number, report)
                continue
            for word in span.split():
                self.check_path(word.rstrip(".,;:"), doc, number, report)
        for match in LINK_RE.finditer(line):
            self.check_link(match.group(1), doc, number, report)


def documents(root: Path) -> list[Path]:
    return [root / "README.md", *sorted((root / "docs").glob("*.md"))]


def main() -> int:
    root = REPO_ROOT
    targets = makefile_targets(root / "Makefile")
    checker = Checker(root, targets)
    report = Report()
    docs = documents(root)
    for doc in docs:
        checker.scan(doc, report)
    for problem in report.problems:
        print(problem, file=sys.stderr)
    if report.problems:
        print(f"docs-check: {len(report.problems)} problem(s)", file=sys.stderr)
        return 1
    print(
        f"docs-check: {len(docs)} documents, {report.paths} paths and links, "
        f"{report.targets} make targets: all exist"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
