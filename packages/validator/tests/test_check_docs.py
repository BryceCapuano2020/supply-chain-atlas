"""scripts/check_docs.py: paths, make targets, SCV_ and E2E_ variables and npm scripts in the docs.

Each test builds a small repository in a temporary directory and runs the checker on a document in
it, so the repository's own documents are not needed. The last test runs the checker on the real
repository.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

from tests.support import load_script

check_docs = load_script("check_docs")

MAKEFILE = "build:\n\tnpm run build\n\n.PHONY: build lint-docs\n"


def make_repo(root: Path, files: dict[str, str]) -> Path:
    """Write each file under root. The document under test is README.md unless a test says so."""
    for relative, text in files.items():
        path = root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    return root


def base_repo(root: Path, readme: str) -> Path:
    return make_repo(
        root,
        {
            "Makefile": MAKEFILE,
            "README.md": readme,
            "package.json": json.dumps({"scripts": {"build": "x", "test": "y"}}),
            "apps/web/package.json": json.dumps({"scripts": {"lint": "eslint ."}}),
            "apps/web/vite.config.ts": "const base = process.env.SCV_BASE ?? '/';\n",
            "apps/web/scripts/postbuild.js": "process.env.SCV_SITE_ORIGIN;\n",
            "apps/web/src/index.ts": "export {};\n",
        },
    )


def run_checker(root: Path, doc: str = "README.md") -> list[str]:
    checker = check_docs.Checker(root, check_docs.makefile_targets(root / "Makefile"))
    report = check_docs.Report()
    checker.scan(root / doc, report)
    problems: list[str] = list(report.problems)
    return problems


def test_a_document_that_names_only_real_things_passes(tmp_path: Path) -> None:
    readme = (
        "# Demo\n\n"
        "Run `make build` and read `apps/web/vite.config.ts`. Set `SCV_BASE` for a sub-path.\n\n"
        "```sh\nSCV_SITE_ORIGIN=https://example.org make build\n```\n\n"
        "Use `npm run lint -w apps/web` and `npm run test`.\n"
    )
    root = base_repo(tmp_path, readme)
    assert run_checker(root) == []


def test_a_missing_path_is_reported_with_its_line(tmp_path: Path) -> None:
    root = base_repo(tmp_path, "Line one.\n\nSee `docs/GONE.md` for more.\n")
    assert run_checker(root) == ["README.md:3: path not found: docs/GONE.md"]


def test_a_make_target_the_makefile_lacks_is_reported(tmp_path: Path) -> None:
    root = base_repo(tmp_path, "Run `make deploy-now`.\n")
    problems = run_checker(root)
    assert problems == ["README.md:1: make target not defined in the Makefile: deploy-now"]


def test_names_listed_in_phony_count_as_targets(tmp_path: Path) -> None:
    targets = check_docs.makefile_targets(make_repo(tmp_path, {"Makefile": MAKEFILE}) / "Makefile")
    assert {"build", "lint-docs"} <= targets


def test_an_environment_variable_nothing_reads_is_reported(tmp_path: Path) -> None:
    root = base_repo(tmp_path, "Set `SCV_NOT_READ` before the build.\n")
    assert run_checker(root) == [
        "README.md:1: environment variable not read by the code or the workflows: SCV_NOT_READ"
    ]


def test_an_environment_variable_a_workflow_reads_passes(tmp_path: Path) -> None:
    root = base_repo(tmp_path, "Set `E2E_PORT` for the run.\n")
    make_repo(root, {".github/workflows/ci.yml": "env:\n  E2E_PORT: '4277'\n"})
    assert run_checker(root) == []


def test_a_variable_named_only_in_a_document_is_not_code(tmp_path: Path) -> None:
    root = base_repo(tmp_path, "Set `SCV_DOC_ONLY`.\n")
    make_repo(root, {"docs/OTHER.md": "The name `SCV_DOC_ONLY` appears here too.\n"})
    assert run_checker(root) == [
        "README.md:1: environment variable not read by the code or the workflows: SCV_DOC_ONLY"
    ]


def test_a_variable_outside_backticks_is_not_checked(tmp_path: Path) -> None:
    root = base_repo(tmp_path, "The SCV_PROSE name is not in a code span.\n")
    assert run_checker(root) == []


def test_a_placeholder_variable_pattern_is_not_a_variable(tmp_path: Path) -> None:
    root = base_repo(tmp_path, "Every `SCV_*` and `E2E_` name is read by the code.\n")
    assert run_checker(root) == []


def test_generated_output_is_not_code(tmp_path: Path) -> None:
    root = base_repo(tmp_path, "Set `SCV_IN_DIST`.\n")
    make_repo(root, {"apps/web/dist/assets/index.js": "process.env.SCV_IN_DIST;\n"})
    assert run_checker(root) == [
        "README.md:1: environment variable not read by the code or the workflows: SCV_IN_DIST"
    ]


def test_code_without_a_suffix_in_githooks_is_read(tmp_path: Path) -> None:
    root = base_repo(tmp_path, "Set `SCV_HOOK` for the hook.\n")
    make_repo(root, {".githooks/pre-push": "SCV_HOOK=1 make typecheck\n"})
    assert run_checker(root) == []


def test_an_npm_script_in_the_root_package_passes(tmp_path: Path) -> None:
    root = base_repo(tmp_path, "Run npm run build from the root.\n")
    assert run_checker(root) == []


def test_a_missing_root_npm_script_is_reported(tmp_path: Path) -> None:
    root = base_repo(tmp_path, "Run `npm run deploy` to publish.\n")
    assert run_checker(root) == ["README.md:1: npm script not in package.json: deploy"]


def test_a_workspace_flag_checks_that_workspace_package(tmp_path: Path) -> None:
    root = base_repo(tmp_path, "Run `npm run lint -w apps/web` and `npm run build -w apps/web`.\n")
    problems = run_checker(root)
    assert problems == ["README.md:1: npm script not in apps/web/package.json: build"]


def test_each_npm_command_on_a_line_is_checked_against_its_own_workspace(tmp_path: Path) -> None:
    root = base_repo(
        tmp_path,
        "Run npm run lint --workspace apps/web, then npm run lint from the root.\n",
    )
    assert run_checker(root) == ["README.md:1: npm script not in package.json: lint"]


def test_a_workspace_without_a_package_file_is_reported(tmp_path: Path) -> None:
    root = base_repo(tmp_path, "Run npm run dev -w apps/absent to start it.\n")
    assert run_checker(root) == ["README.md:1: no package.json at apps/absent/package.json"]


def test_a_fenced_block_under_the_ignore_marker_is_skipped(tmp_path: Path) -> None:
    readme = (
        "<!-- docs-check: ignore -->\n"
        "```text\n"
        "research/gone/ and `SCV_SKIPPED` and npm run missing\n"
        "```\n"
    )
    root = base_repo(tmp_path, readme)
    assert run_checker(root) == []


def test_a_link_to_a_missing_file_is_reported(tmp_path: Path) -> None:
    root = base_repo(
        tmp_path, "See [the guide](docs/NOPE.md) and [the site](https://example.org).\n"
    )
    assert run_checker(root) == ["README.md:1: link target not found: docs/NOPE.md"]


def test_a_declared_generated_output_passes_in_a_fresh_checkout(tmp_path: Path) -> None:
    # None of these exist, as in a clean clone. Each is declared in GENERATED_OUTPUTS.
    readme = "Built by `make build` into `apps/web/dist/`, with `catalog.json` beside the copy.\n"
    root = base_repo(tmp_path, readme)
    assert run_checker(root) == []


def test_a_nested_file_under_a_declared_directory_passes(tmp_path: Path) -> None:
    root = base_repo(tmp_path, "The private capture is `research/demo/raw/page.html`.\n")
    assert run_checker(root) == []


def test_a_declared_name_is_not_a_license_for_any_other_path(tmp_path: Path) -> None:
    root = base_repo(tmp_path, "See `apps/web/distant/` for more.\n")
    assert run_checker(root) == ["README.md:1: path not found: apps/web/distant/"]


def test_a_directory_that_git_ignores_passes_even_when_absent(tmp_path: Path) -> None:
    # A directory pattern matches only a path git knows is a directory, so the checker asks with a
    # trailing slash. The directory does not exist here, as in a clean clone.
    root = base_repo(tmp_path, "Written to `out-cache/` by the build.\n")
    (root / ".gitignore").write_text("out-cache/\n", encoding="utf-8")
    subprocess.run(["git", "init", "-q"], cwd=root, check=True)
    assert run_checker(root) == []


def test_a_path_that_git_does_not_ignore_still_fails_inside_a_repository(tmp_path: Path) -> None:
    root = base_repo(tmp_path, "Written to `out-cache/` by the build.\n")
    (root / ".gitignore").write_text("other-cache/\n", encoding="utf-8")
    subprocess.run(["git", "init", "-q"], cwd=root, check=True)
    assert run_checker(root) == ["README.md:1: path not found: out-cache/"]


def test_every_generated_output_says_what_writes_it() -> None:
    assert check_docs.GENERATED_OUTPUTS
    for pattern, reason in check_docs.GENERATED_OUTPUTS.items():
        assert reason.strip(), pattern


def test_the_repository_documents_pass_the_checker() -> None:
    assert check_docs.main() == 0
