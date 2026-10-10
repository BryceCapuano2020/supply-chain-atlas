#!/usr/bin/env python3
"""Check that README.md and docs/*.md name only things that exist.

Stdlib only. Checked in README.md and every docs/*.md:

- backticked repository paths (a token with a slash, a known file extension or a leading dot),
  markdown link targets, and the `make <target>` commands in code spans and fenced command lines.
  A path passes when it exists, when it is relative to the document that names it, when git
  ignores it, or when it matches GENERATED_OUTPUTS below. The last two cover generated and optional
  output that a fresh checkout does not have. A path that is none of these fails. A bare file name
  must exist somewhere in the repository, or be listed in GENERATED_OUTPUTS.
- every environment variable with the SCV_ or E2E_ prefix in a code span or a fenced line must be
  read somewhere in the code or the workflows (CODE_ROOTS), so a document cannot describe a switch
  that nothing reads.
- every `npm run <name>` names a script in the package.json it runs in: the workspace named by `-w`
  or `--workspace` on the same command, or else the root package.json.

Not checked: URLs, globs, placeholders (<id>, OWNER/REPO), absolute routes, environment variables
outside code spans and fenced lines, and every line of a fenced block preceded by the line
`<!-- docs-check: ignore -->`.
"""

from __future__ import annotations

import fnmatch
import json
import os
import re
import subprocess
import sys
from collections.abc import Iterable, Iterator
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
SKIPPED_DIRS = frozenset(
    {".git", "node_modules", "__pycache__", ".venv", ".mypy_cache", ".ruff_cache", ".pytest_cache"}
)
# Generated and optional output that a fresh checkout does not have. A document may name these,
# so a path that matches an entry passes even when it is absent. The entries are fnmatch
# patterns, matched against the repository-relative path or against a bare name. Each entry
# says what writes it. A directory entry also excludes its contents from the environment scan.
GENERATED_OUTPUTS: dict[str, str] = {
    # The production build: vite build, then apps/web/scripts/postbuild.js. Written by `make build`.
    "apps/web/dist": "the production build, written by make build",
    # The product data copied for the app, with catalog.json beside it. Written by sync_products.py.
    "apps/web/public/products": "copied product data, written by scripts/sync_products.py",
    # The catalog's derived entries, written beside the copy above. Named by bare name in some docs.
    "catalog.json": "the catalog entries, written by scripts/sync_products.py beside the copy",
    # Vitest's coverage report. Written by make test-web.
    "apps/web/coverage": "Vitest coverage, written by make test-web",
    # The Playwright HTML report and per-test output. Written when an end-to-end or visual run runs.
    "apps/web/playwright-report": "Playwright report, written by make e2e-run and make visual",
    "apps/web/test-results": "Playwright per-test output, written by make e2e-run and make visual",
    # The Lighthouse CI reports. Written by make lighthouse; not committed.
    "lighthouse-report": "Lighthouse CI reports, written by make lighthouse",
    # Private publisher captures and their log, written by scripts/capture_source.py. Git ignores
    # both, and a fresh clone has neither, which is why the merge says it skipped raw verification.
    "research/*/raw": "private captures, written by scripts/capture_source.py, not in git",
    "research/*/captures.jsonl": "private capture log, written by capture_source.py, not in git",
}
# Where an environment variable is read. Documents are not among them, so a document cannot vouch
# for its own claim.
CODE_ROOTS = ("apps/web", "scripts", "packages/validator", ".github", ".githooks", "Makefile")
BINARY_SUFFIXES = frozenset(
    {".png", ".jpg", ".woff", ".woff2", ".ttf", ".otf", ".zip", ".gz", ".pdf"}
)
SPAN_RE = re.compile(r"`([^`\n]+)`")
LINK_RE = re.compile(r"\[[^\]\n]*\]\(([^)\s]+)\)")
TARGET_RE = re.compile(r"^[a-z][a-z0-9-]*$")
PATH_RE = re.compile(r"^[A-Za-z0-9._][A-Za-z0-9._+@-]*(?:/[A-Za-z0-9._+@-]+)*/?$")
MAKE_LINE_RE = re.compile(r"^\s*(?:\$\s+)?make(?:\s+(.*))?$")
MAKE_SPAN_RE = re.compile(r"^make(?:\s+(.*))?$")
ENV_NAME_RE = re.compile(r"(?<![A-Za-z0-9_])((?:SCV|E2E)_[A-Z0-9_]*[A-Z0-9])(?![A-Za-z0-9_])")
NPM_RUN_RE = re.compile(r"\bnpm run ([A-Za-z0-9][A-Za-z0-9:_.-]*)")
WORKSPACE_RE = re.compile(r"(?:^|\s)(?:-w|--workspace)(?:=|\s+)([A-Za-z0-9_./@-]+)")
NON_PATH_CHARS = frozenset("*?{}<>[]|=:$\\'\"~")


class Report:
    """What one run found and how much it checked. Plain attributes, so no dataclass is needed."""

    def __init__(self) -> None:
        self.problems: list[str] = []
        self.paths = 0
        self.targets = 0
        self.variables = 0
        self.scripts = 0


def makefile_targets(makefile: Path) -> frozenset[str]:
    text = makefile.read_text(encoding="utf-8")
    targets: set[str] = set()
    for line in text.splitlines():
        match = re.match(r"^([A-Za-z][A-Za-z0-9_.-]*)\s*:(?!=)", line)
        if match:
            targets.add(match.group(1))
    phony = re.search(r"^\.PHONY:(.*(?:\\\n.*)*)", text, re.M)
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


def declared(relative: str) -> bool:
    """True when a repository-relative path, or a bare name, is a declared generated output."""
    bare = relative.rstrip("/")
    # A declared directory covers the files inside it, so a document may name one of them.
    return any(
        fnmatch.fnmatchcase(bare, pattern) or fnmatch.fnmatchcase(bare, pattern + "/*")
        for pattern in GENERATED_OUTPUTS
    )


def code_files(root: Path) -> Iterator[Path]:
    """Every file under CODE_ROOTS that the code or the workflows read, minus generated output."""
    for entry in CODE_ROOTS:
        base = root / entry
        if base.is_file():
            yield base
        elif base.is_dir():
            for current, dirs, files in os.walk(base):
                dirs[:] = sorted(
                    name
                    for name in dirs
                    if name not in SKIPPED_DIRS
                    and not declared((Path(current) / name).relative_to(root).as_posix())
                )
                for name in sorted(files):
                    path = Path(current) / name
                    if path.suffix not in BINARY_SUFFIXES:
                        yield path


def code_env_names(root: Path) -> frozenset[str]:
    """The SCV_ and E2E_ names that appear in the code, the workflows or the Makefile."""
    names: set[str] = set()
    for path in code_files(root):
        names.update(ENV_NAME_RE.findall(path.read_text(encoding="utf-8", errors="replace")))
    return frozenset(names)


def git_ignores(root: Path, path: str) -> bool:
    """True when git ignores the path. A directory pattern such as `dist/` matches a path only when
    git knows the path is a directory, and a directory that does not exist is not known to be one.
    So the path is also asked with a trailing slash. Outside a git repository nothing is ignored."""
    spellings = {path, path.rstrip("/") + "/"}
    for spelling in sorted(spellings):
        try:
            result = subprocess.run(
                ["git", "check-ignore", "-q", "--no-index", "--", spelling],
                cwd=root,
                capture_output=True,
                check=False,
            )
        except FileNotFoundError:
            return False
        if result.returncode == 0:
            return True
    return False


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
    # A trailing slash marks a directory, so `out/` is a path even without a known suffix.
    looks_like_path = (
        "/" in candidate or bare.startswith(".") or Path(bare).suffix in KNOWN_SUFFIXES
    )
    if not looks_like_path:
        return None
    # A segment in capitals is a placeholder such as OWNER/REPO in a command template, not a path.
    if any(segment.isupper() for segment in bare.split("/")[:-1]):
        return None
    return candidate


class Checker:
    def __init__(
        self,
        root: Path,
        targets: frozenset[str],
        code_env: frozenset[str] | None = None,
    ) -> None:
        self.root = root
        self.targets = targets
        self.names = repository_names(root)
        self.code_env = code_env_names(root) if code_env is None else code_env
        self._ignored: dict[str, bool] = {}
        self._scripts: dict[Path, frozenset[str]] = {}

    def _ignored_by_git(self, path: str) -> bool:
        if path not in self._ignored:
            self._ignored[path] = git_ignores(self.root, path)
        return self._ignored[path]

    def path_resolves(self, candidate: str, doc: Path) -> bool:
        """A path is acceptable when it exists, when git ignores it, or when it is declared as
        generated or optional output. A bare name must exist somewhere in the repository."""
        bare = candidate.rstrip("/")
        if "/" not in bare and not bare.startswith(".") and bare in self.names:
            return True
        return (
            (self.root / bare).exists()
            or (doc.parent / bare).exists()
            or declared(bare)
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

    def check_variables(self, text: str, doc: Path, line: int, report: Report) -> None:
        for name in ENV_NAME_RE.findall(text):
            report.variables += 1
            if name not in self.code_env:
                report.problems.append(
                    f"{self.where(doc, line)}: environment variable not read by the code or the "
                    f"workflows: {name}"
                )

    def package_scripts(self, manifest: Path) -> frozenset[str] | None:
        """The script names of a package.json, or None when the file is missing."""
        if manifest not in self._scripts:
            if not manifest.is_file():
                return None
            data = json.loads(manifest.read_text(encoding="utf-8"))
            scripts = data.get("scripts", {}) if isinstance(data, dict) else {}
            self._scripts[manifest] = (
                frozenset(scripts) if isinstance(scripts, dict) else frozenset()
            )
        return self._scripts[manifest]

    def check_npm(self, text: str, doc: Path, line: int, report: Report) -> None:
        runs = list(NPM_RUN_RE.finditer(text))
        for index, match in enumerate(runs):
            end = runs[index + 1].start() if index + 1 < len(runs) else len(text)
            workspace = WORKSPACE_RE.search(text[match.end() : end])
            folder = workspace.group(1).rstrip("/") if workspace is not None else ""
            manifest = self.root / folder / "package.json" if folder else self.root / "package.json"
            report.scripts += 1
            scripts = self.package_scripts(manifest)
            where = self.where(doc, line)
            if scripts is None:
                report.problems.append(
                    f"{where}: no package.json at {manifest.relative_to(self.root)}"
                )
            elif match.group(1) not in scripts:
                report.problems.append(
                    f"{where}: npm script not in {manifest.relative_to(self.root).as_posix()}: "
                    f"{match.group(1)}"
                )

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
        self.check_variables(line, doc, number, report)
        self.check_npm(line, doc, number, report)

    def scan_prose_line(self, line: str, doc: Path, number: int, report: Report) -> None:
        for match in SPAN_RE.finditer(line):
            span = match.group(1).strip()
            make_match = MAKE_SPAN_RE.match(span)
            if make_match:
                self.check_make((make_match.group(1) or "").split(), doc, number, report)
                continue
            for word in span.split():
                self.check_path(word.rstrip(".,;:"), doc, number, report)
            self.check_variables(span, doc, number, report)
        for match in LINK_RE.finditer(line):
            self.check_link(match.group(1), doc, number, report)
        self.check_npm(line, doc, number, report)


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
        f"{report.targets} make targets, {report.variables} environment variables, "
        f"{report.scripts} npm scripts: all exist"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
