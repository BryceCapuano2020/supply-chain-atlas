# Contributing

This project uses trunk-based development. `main` is the only long-lived branch. Every commit on `main` passes CI, and a green commit on `main` is deployed to GitHub Pages. The editorial standard for an item is in [CATALOG.md](CATALOG.md). The contract that the data follows is in [CONTRACT.md](CONTRACT.md).

## Prerequisites

- **Node 22** (see `.nvmrc`) with npm.
- **Python 3.11 or later** as `python3`. The `scripts/` tools and the web app's `predev` and `prebuild` hooks use it. The merge script and the determinism check need nothing else.
- **[uv](https://docs.astral.sh/uv/) 0.9.28**. CI pins this version and Python 3.14. `packages/validator/uv.lock` fixes the Python dependencies.
- **make**.
- **actionlint 1.7.12** and **shellcheck** for `make lint-actions`: `brew install actionlint shellcheck`.
- **Chromium** for the end-to-end tests, the share images and `make lighthouse`: `make browsers`, once per machine. Lighthouse uses the Chromium that Playwright installs, so its browser version is the one this repository pins. `CHROME_PATH` overrides it.
- **git**, for `make clean-clone-check`, which exports `HEAD` with `git archive`.

## Setup

```sh
make install   # npm ci --ignore-scripts, and uv sync for packages/validator
make hooks     # point git at the committed hooks in .githooks
make browsers  # once per machine: Chromium for make e2e and the share images (Playwright's download is never run by npm ci)
```

`make install` and CI pass `--ignore-scripts` to `npm ci`, so dependency install scripts do not run. The web app's `predev` and `prebuild` hooks still run, because they are not install scripts.

## Workflow

1. Branch from `main`. Keep the branch short-lived: a day or two, not a week.
2. Make a small PR with one purpose. If a feature is too big for one PR, split it into steps that each leave `main` working.
3. Run `make ci` before you push. It is the full gate, in the same order as CI.
4. Open a PR. Both required checks must pass: `ci-ok` and `pr-title`.
5. Squash merge. The PR title becomes the commit message on `main`, so the title must follow the rule below.

**What a release is.** A green commit on `main` is deployed, and the deploy is the release of the site. Versions and tags are described under [Versioning](#versioning), and a release is made with the [release checklist](#release-checklist).

## Versioning

Three things are versioned, separately. A change to one does not change the others.

### The site

The site is versioned with **semantic version tags** on commits on `main`: `vMAJOR.MINOR.PATCH`, for example `v0.1.0`. The first release is `v0.1.0`. Versions below 1.0.0 may still change an address, and the owner moves to `v1.0.0` when the catalog is public and its addresses are meant to hold.

- **MAJOR** when a published address changes meaning or is removed, such as an item's `items/<id>/` page or a file under `/products/`, or when a reader-facing feature is removed.
- **MINOR** when a study or a page section is added, or a reader can do something new.
- **PATCH** for a fix that a reader would not name as a change, including fixes to the build, the tests and the documents.

A tag is made by hand, on a commit whose deploy has succeeded, with an annotated message that names the release. CI never creates a tag. The section of [CHANGELOG.md](../CHANGELOG.md) for the version is written in the same change as the tag. The `version` fields in `package.json` are not the site version and are not kept in step with it.

### The bundle contract

The bundle contract has its own version, the bundle's `schema_version`. It is **2.2** today. Its policy is in [CONTRACT.md](CONTRACT.md#versioning-policy):

- A **minor** version (2.3, 2.4) is additive. Bundles that carry none of its new fields keep passing the gate.
- A **major** version (3.0) changes or removes a field, or changes what a rule means. It needs a migration script under `scripts/` and a decision record in [DECISIONS.md](DECISIONS.md).

The contract is versioned by the code that enforces it, so a change to a version comes with its rules, their tests, the schema in `apps/web/src/contract/` and the fixtures, in one change. The site release that first ships a new contract version names it in its CHANGELOG entry.

### Each item's study

An item's study has no version number. It has two dates and one file:

- `researched_at`, the first research date, set when the study is first merged.
- `revised_at`, the last change to the study. Set by hand in `research/<id>/meta.json` when it is given, and otherwise taken from the latest snapshot (decision D8 in CONTRACT.md). It is never earlier than `researched_at`, and the reader sees it on the item's page, in the catalog and in the page's `dateModified`.
- `research/<id>/CHANGELOG.md`, the study's own changelog, in Keep a Changelog form. Each revision has one entry, headed by its `revised_at` date. An entry lists what changed in the study, in short lines that name each source, claim or gap it adds, changes or removes, and the reason for each change. A correction that a reader raised through the correction form is recorded here too, with the reference to its issue.

**A change to a study updates its changelog and its `revised_at`.** When a pull request changes a study's bundle, its claims or its findings, it sets `revised_at` in `research/<id>/meta.json` to the time of the change and adds a dated entry to `research/<id>/CHANGELOG.md`. `make data-check` runs `scripts/check_acknowledged.py changelog`, which fails when the day of `revised_at` is later than the newest heading in the changelog. The check is deliberately simple: it compares dates, and a reviewer checks that the entry says what changed.

The file is not created by `make new-product`. Its first entry is written with the first revision, so there is no empty changelog to maintain. A revision that changes a claim's statement, its tier, its lead claims or its summary is a revision, and a change that only moves the layout of the page is not.

## Release checklist

Before a site version is tagged:

1. The CI run on the commit is green (`ci-ok`), and the deploy run for it succeeded.
2. At the Pages address, the front page and each study load, and each study's share image opens.
3. `make ci` passed locally, or the PR says that CI is the authority and why.
4. `make lighthouse` passes. A warning in its report (performance or the largest contentful paint, see [Lighthouse](#lighthouse)) that is over its budget is written into the release's CHANGELOG entry, with its measured value and why it is accepted.
5. `make lint-docs` passes, and the deployment variables in the README match the workflows.
6. The most recent weekly `revalidate` run is green, or each new acknowledgement it asked for is recorded in the release notes, with its review date (see [Revalidation](#revalidation)).
7. [CHANGELOG.md](../CHANGELOG.md) has the release's entries under a new heading with its version and date, above a fresh, empty `[Unreleased]` heading. Each entry names its PR.
8. The tag is made on the commit that was deployed: `git tag -a vX.Y.Z <commit> -m "Release X.Y.Z"`, then `git push origin vX.Y.Z`.
9. If the bundle contract changed, the release names the schema version. If a study changed, its `revised_at` and its `research/<id>/CHANGELOG.md` entry are in `main`.

## Pull request titles

Titles use Conventional Commits. Allowed types: `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `chore`, `ci`, `build`, `revert`. A scope is optional, and a breaking change adds `!` before the colon.

Examples: `feat(globe): draw origin arcs`, `fix(validator): reject empty quotes`, `feat!: rebuild the bundle contract`.

The `pr-title` workflow checks this on every pull request, and the check is required.

## Repository settings

These settings are not stored in the repository. Apply them once the repository is on GitHub.

**Branch ruleset.** The ruleset is in `.github/rulesets/main.json`. It requires the `ci-ok` and `pr-title` checks, allows squash merges only, requires linear history, and blocks force pushes and deletion of `main`. It requires 0 approvals while there is one maintainer, because GitHub does not let an author approve their own pull request. Raise the count when there is a second reviewer. Apply it with:

```sh
gh api --method POST repos/OWNER/REPO/rulesets --input .github/rulesets/main.json
```

Replace `OWNER/REPO`. To change a ruleset that exists, run `gh api repos/OWNER/REPO/rulesets` to find its id, then send the file with `gh api --method PUT repos/OWNER/REPO/rulesets/<id> --input .github/rulesets/main.json`.

**Pages.** Settings, Pages, Source: **GitHub Actions**. The deploy reads the site's origin and base path from Pages through `configure-pages`, so Pages must be enabled before the first deploy. A custom domain is set in the same place, and the origin of every link follows it.

**Deployment branch policy.** Settings, Environments, `github-pages`, Deployment branches: **Selected branches**, and select `main` only.

**Security.** Enable secret scanning, push protection and Dependabot alerts. See [SECURITY.md](SECURITY.md).

**CodeQL is not a required check.** `codeql.yml` runs its analysis on pull requests, on `main` and weekly. It is not in `ci-ok` and not in the ruleset, so a CodeQL alert does not block a merge. Its alerts appear under the repository's code scanning results. To make it block, add its check to `needs` of `ci-ok`, or add it to the ruleset as a required check, in the same change.

## How a commit reaches the site

- **Pull requests and the merge queue** run the CI workflow. Its `ci-ok` check is what the ruleset requires.
- **A push to `main`** runs the CI workflow on that commit. Its `ci-ok` check is on the commit. The gate runs once per commit.
- **The deploy** (`deploy.yml`) starts when a CI run finishes. It acts only if that run succeeded on a push to `main`, or on a manual dispatch of CI on `main`. It checks out the exact commit that run tested, and it skips the deploy when `main` has moved on, because the newer commit's own run deploys it.
- **The build for Pages** sets `SCV_BASE` to the base path and `SCV_SITE_ORIGIN` to the origin, both from `configure-pages`, and it sets `SCV_SHARE_IMAGES=1`. The origin is `steps.pages.outputs.origin`, which is the scheme and host with no path. `postbuild.js` adds the base path itself, so `base_url`, which already holds the path, must not be used.
- **A redeploy** of `main` without a new commit: run CI on `main` from the Actions tab with **Run workflow**. The deploy follows that run.

This arrangement is decision ADR-11 in [DECISIONS.md](DECISIONS.md). The gate was once run twice on every push to `main`, once by CI and once by the deploy, and this removes the second run.

## Hooks and the gate

`make hooks` points git at `.githooks`.

- **pre-commit** checks the staged content, not the working tree. Unstaged edits neither hide a problem nor block a commit. It runs Prettier and ESLint (with `--max-warnings 0`) on staged web files, Ruff with the validator's configuration on staged Python files, the validator on staged bundles, and the product folder check when `data/products/` changes.
- **pre-push** runs `make typecheck validate-data data-check`.
- **`make ci`** is the full gate. CI runs the same targets.

The hooks are a convenience. CI is the authority: a commit that skips the hooks with `--no-verify` still has to pass CI. `make lint-hooks` checks the hook scripts themselves with shellcheck, and `make lint-actions` runs it first.

## Make targets

`make help` lists every target with a one-line description. The table below says what each one runs.

| Target                            | What it runs                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `make install`                    | `install-web` and `install-py`                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `make install-web`                | `npm ci --ignore-scripts` for the workspace                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `make install-py`                 | `uv sync --locked` for the validator                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `make dev`                        | the web app's Vite dev server                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `make hooks`                      | points git at `.githooks`                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `make browsers`                   | installs Chromium for Playwright, for the end-to-end tests and the share images                                                                                                                                                                                                                                                                                                                                                                                 |
| `make lint`                       | `lint-web`, `lint-py`, `lint-actions`, `lint-docs`                                                                                                                                                                                                                                                                                                                                                                                                              |
| `make lint-web`                   | Prettier check and ESLint for `apps/web`                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `make lint-py`                    | Ruff check and format for `packages/validator`, then for all of `scripts/` with the validator's configuration                                                                                                                                                                                                                                                                                                                                                   |
| `make lint-actions`               | `lint-hooks`, then actionlint on `.github/workflows`                                                                                                                                                                                                                                                                                                                                                                                                            |
| `make lint-hooks`                 | shellcheck on `.githooks/*`                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `make lint-docs`                  | `scripts/check_docs.py`: every path, link and `make` target that `README.md` and `docs/*.md` name must exist, every `SCV_` or `E2E_` variable they name must be read by the code or the workflows, and every `npm run` script must exist in the package it runs in. A path passes when it exists, when git ignores it, or when `GENERATED_OUTPUTS` in the script declares it. That list holds the generated and optional output, with the reason for each entry |
| `make typecheck`                  | `typecheck-web` (`tsc --noEmit`) and `typecheck-py` (mypy, strict, over the validator and all of `scripts/`)                                                                                                                                                                                                                                                                                                                                                    |
| `make typecheck-web`              | `npm run typecheck`: `tsc --noEmit` for the app and its Node-side config                                                                                                                                                                                                                                                                                                                                                                                        |
| `make typecheck-py`               | mypy, strict, over the validator and all of `scripts/`                                                                                                                                                                                                                                                                                                                                                                                                          |
| `make test`                       | `test-web` (Vitest with coverage) and `test-py` (pytest, then the coverage gate)                                                                                                                                                                                                                                                                                                                                                                                |
| `make test-web`                   | `npm run test`: Vitest with coverage, which prints the figures the suite reaches                                                                                                                                                                                                                                                                                                                                                                                |
| `make test-py`                    | pytest for the validator and the scripts, then `coverage-py`                                                                                                                                                                                                                                                                                                                                                                                                    |
| `make coverage-py`                | fails below 95% line coverage of the validator package; prints the scripts' coverage separately                                                                                                                                                                                                                                                                                                                                                                 |
| `make validate-data`              | the integrity gate on every bundle, the product folder check, and both web test fixtures (`TEST_FIXTURES` in the Makefile). `VALIDATOR_FLAGS=--strict` makes warnings fail too                                                                                                                                                                                                                                                                                  |
| `make data-check`                 | `merge_findings.py --check`, `xlab_rs7.py --check`, `check_illustration.py --check --all` (every item's illustration against the standard, and its findings against the drawing), and `check_acknowledged.py changelog` (each revised study has a changelog entry). It rebuilds the bundle in memory and fails if a committed file differs                                                                                                                      |
| `make new-product`                | `scripts/new_product.py`: scaffolds `research/<id>/` with `ID=`, `NUMBER=`, `TITLE=` and `CATEGORY=`. It never overwrites a folder and never writes a bundle                                                                                                                                                                                                                                                                                                    |
| `make build`                      | `sync_products.py --require-products`, then the production build of `apps/web`, including `postbuild.js`                                                                                                                                                                                                                                                                                                                                                        |
| `make size`                       | the gzipped JavaScript budget check, after a build                                                                                                                                                                                                                                                                                                                                                                                                              |
| `make e2e`                        | `build`, then `e2e-run`                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `make e2e-run`                    | `npm run e2e`: Playwright, against the existing `apps/web/dist`. It does not run the visual suite                                                                                                                                                                                                                                                                                                                                                               |
| `make visual`                     | builds, then `npm run visual -w apps/web`: the visual suite, in the pinned Playwright image when Docker runs (see [Visual regression](#visual-regression))                                                                                                                                                                                                                                                                                                      |
| `make visual-update`              | builds, then `npm run visual:update -w apps/web`: the same suite, writing new baselines                                                                                                                                                                                                                                                                                                                                                                         |
| `make lighthouse`                 | `npx @lhci/cli@0.15.1 autorun` on `apps/web/dist`, for the home page and the first two items of `apps/web/dist/products/catalog.json`, with the Chromium that `make browsers` installs (`CHROME_PATH` overrides it). It fails on an error-level assertion, and records the warnings in the report                                                                                                                                                               |
| `make illustration-check ID=<id>` | `check_illustration.py --check <id>`: one item's illustration against [ILLUSTRATIONS.md](ILLUSTRATIONS.md), its bundle and its findings. `ID` is required                                                                                                                                                                                                                                                                                                       |
| `make revalidate`                 | `make validate-data`, then `scv_validator --json` over every bundle and fixture, then `check_acknowledged.py warnings` and `check_acknowledged.py changelog`. The gate's errors fail, and its warnings fail unless they are acknowledged in time. See [Revalidation](#revalidation)                                                                                                                                                                             |
| `make clean-clone-check`          | Exports `HEAD` into a temporary directory, overlays the tracked files that differ from `HEAD` in the working tree, and runs `install`, `lint`, `typecheck`, `test`, `validate-data`, `data-check`, `build` and `size` there. See [Clean-clone check](#clean-clone-check)                                                                                                                                                                                        |
| `make ci`                         | `lint typecheck test validate-data data-check build size e2e visual lighthouse`, in CI order                                                                                                                                                                                                                                                                                                                                                                    |
| `make help`                       | the list of every target                                                                                                                                                                                                                                                                                                                                                                                                                                        |

The end-to-end runs take `E2E_PORT` (the main preview, 4173 by default), `E2E_SUB_PATH_PORT` (the sub-path build, 4174 by default) and `E2E_BASE_URL` (to test a server that is already running). Outside CI, a server already listening on a port is reused. CI always starts its own. Pick free ports when another preview is running. When you run one spec on a machine whose default ports are busy, use `E2E_PORT=4277 E2E_SUB_PATH_PORT=4378`.

The build reads `SCV_BASE`, `SCV_SITE_ORIGIN` and `SCV_SHARE_IMAGES`. The README lists them, with what each does.

`make size` reads the budgets from the Makefile (`ENTRY_BUDGET_KB` and `TOTAL_BUDGET_KB`) and prints the sizes it measures.

## CI

Workflows are in `.github/workflows/`. CI and `make ci` run the same Makefile targets. There are two deliberate exceptions:

- **actionlint** in the `lint` job uses the pinned raven-actions action for actionlint. `make lint-actions` runs the same actionlint version, 1.7.12, from the local binary.
- **e2e** and **lighthouse** run `make e2e-run` and `make lighthouse` on the `web-dist` artifact that the `build` job produced with `make build`. They do not build again. `make ci` builds first and then runs the same targets. The sub-path project in `apps/web/playwright.config.ts` syncs the product data and builds its own copy, so `e2e-run` needs nothing from the checkout but the dist.

| Job                 | Runs                                                                | Notes                                                                                                                                                                                                                                                                                    |
| ------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lint`              | `make lint-web lint-py lint-docs lint-hooks`, then actionlint       | Ruff for `scripts/` uses the validator's configuration. `lint-docs` checks the documents against the working tree, and the clean-clone check runs it on a fresh copy                                                                                                                     |
| `typecheck`         | `make typecheck`                                                    | Includes mypy over `scripts/`                                                                                                                                                                                                                                                            |
| `test-web`          | `make test-web`                                                     | Coverage is uploaded as `web-coverage`                                                                                                                                                                                                                                                   |
| `test-validator`    | `make test-py`                                                      | Enforces the 95% floor on the validator package, and runs `check_docs.py`'s tests                                                                                                                                                                                                        |
| `data`              | `make validate-data`, then `make data-check`                        | Fails when no bundle is found, when a committed bundle, index or illustration differs from what the scripts build, when an illustration breaks the standard, or when a revised study has no changelog entry. It runs without the private raw captures, which a fresh clone does not have |
| `build`             | `make build size`                                                   | Uploads `web-dist`. It fails if the upload finds no files                                                                                                                                                                                                                                |
| `e2e`               | `make e2e-run` on the `web-dist` artifact                           | Playwright on `vite preview`, with the same build that passed `build`. The report is uploaded on failure                                                                                                                                                                                 |
| `visual`            | `make visual`, in the pinned Playwright Noble image                 | Required on pull requests, the merge queue and pushes to `main`. Linux screenshot baselines are committed and checked on every run. See [Visual regression](#visual-regression)                                                                                                          |
| `lighthouse`        | `make lighthouse` on the `web-dist` artifact, after `make browsers` | The home page and the first two items of the catalog. Accessibility, best practices, SEO and the total bytes are errors. Performance and the largest contentful paint are warnings in the report. The reports are uploaded whether or not the assertions pass                            |
| `dependency-review` | Pull requests only                                                  | Blocks high-severity advisories and licences outside the allow list                                                                                                                                                                                                                      |
| `ci-ok`             | Requires every job above to pass                                    | The required check. A skipped job passes only when it is `dependency-review` on a non-PR event                                                                                                                                                                                           |

The Pages build is checked by its own smoke test in `deploy.yml`, before the upload. It serves `dist` under the base path, and it fails the deploy unless these answer 200: the index page, a hashed script, the product index and catalog, the first study's page, sitemap.xml, robots.txt, the 404 page and the share images. It also fails unless the first study's canonical link and `og:image` start with the site origin and name no local address.

Other workflows:

- `codeql.yml`: CodeQL for JavaScript/TypeScript and Python, on pull requests, on `main`, and weekly. It is not a required check, as described above.
- `pr-title.yml`: the Conventional Commits check, required by the ruleset.
- `links.yml`: a weekly, report-only check that the source URLs in the bundles still answer. It opens no issue and is not required. The report is the `link-report` artifact.
- `revalidate.yml`: weekly, and on demand. It runs `make revalidate` (the gate, with the warnings compared with the acknowledged list), checks every source link against the acknowledged list, and fails only on a new problem or an expired acknowledgement. See [Revalidation](#revalidation). It opens no issue.
- `deploy.yml`: the Pages deployment, described above.

**Adding a CI job.** Every new job must be added to `needs` of `ci-ok` in `.github/workflows/ci.yml`. A job that is not listed is not enforced. The comment at the top of that file says the same.

**Coverage that is reported, not gated.** The validator package has a 95% line floor, enforced by `make coverage-py`. The repository scripts are measured and printed, and no number gates them. Their coverage is informational.

## Bundle size budget

`make size` checks the gzipped JavaScript after a build against two budgets, `ENTRY_BUDGET_KB` (the entry script and its preloads) and `TOTAL_BUDGET_KB` (all JavaScript). Both are set once, in the Makefile, and `make size` prints the sizes it measures. The numbers are not written in this document, because they change with every feature. [ARCHITECTURE.md](ARCHITECTURE.md#performance-notes) says what the entry contains and which parts could be loaded later.

A budget is raised only in the same pull request that causes the growth, and the reason is written in that pull request. A budget is set from a measured build with some margin, not from a guess. The lazy chunks, the canvas globe and the 50m country atlas, count toward the total, because a reader who zooms in downloads them.

## Lighthouse

`apps/web/lighthouserc.json` holds the assertions, and `make lighthouse` runs them. It audits the home page and the first two items of the built `apps/web/dist/products/catalog.json` (one item, if the catalog has one), three runs each, and it uses the median. A second item is measured without an edit to any file. The browser is the Chromium that Playwright installs with `make browsers`, so its version is the one the repository pins, and `CHROME_PATH` is only for a local override.

| Assertion                | Level                                   | What it means                                                                           |
| ------------------------ | --------------------------------------- | --------------------------------------------------------------------------------------- |
| Accessibility            | error, exactly 1                        | The page has no accessibility finding that Lighthouse can check.                        |
| Best practices           | error, at least 0.95                    | Security and browser-compatibility checks.                                              |
| SEO                      | error, at least 0.95                    | Titles, descriptions, links and crawlability.                                           |
| Total byte weight        | error, at most the budget in the file   | The bytes a page downloads. It does not depend on the runner's speed.                   |
| Performance score        | warning, at least 0.9                   | Speed on a simulated phone. It depends on the runner, so it does not fail the run.      |
| Largest contentful paint | warning, at most the budget in the file | The time to the largest element. It depends on the runner, so it does not fail the run. |

The errors are the assertions that are the same on any machine, so a failure is a change in the page. The two warnings are the measures that move with the runner's speed. A run with a warning still passes, and the warning is in the report.

**Reading the report.** `make lighthouse` writes one HTML report and one JSON report for each run into `lighthouse-report/`. The CI job uploads the folder as the `lighthouse-report` artifact. Open the HTML report for the page. The scores are at the top, and each audit under a score says what it measures and what it found. The LHCI summary in the log lists each assertion with its level, so a warning is visible there as well.

**When to act on a drop.** A drop in the performance score is not, by itself, a reason to change the code. Act when all of these hold:

- the drop repeats on the next run of the same commit, or on a second run on a local machine;
- the page's bytes or its layout changed in the same pull request, which the byte-weight error and the bundle budget already show;
- the largest contentful paint moved with the score, and the report's opportunities name the cause.

When the cause is the page, fix it in the same pull request, or lower the score's expectation with its reason in that pull request. When the cause is the runner, record it in the release notes and leave the budget as it is. The byte-weight error is the one to act on first, because it does not depend on the runner.

## Visual regression

`apps/web/e2e/visual.spec.ts` takes screenshots of the catalog (desktop and phone), an item at its intro, a manually selected globe finding, one chain finding, one unknown finding, the dossier, the build differences, the parts table, the sources, the method, the evidence drawer, the not-found page, and mobile chain, unknown, selected-part and evidence-drawer states. The unknown finding's answer appears in the current finding beside one object locator; there is no separate question-list plate. It compares the shots with the baselines in `apps/web/e2e/visual.spec.ts-snapshots/` and catches layout or colour changes that no assertion names.

**What runs.** The suite is a Playwright project called `visual`. It runs only when `SCV_VISUAL=1` is set, which `npm run visual` does, so `npm run e2e` and `make e2e` never compare screenshots. Each shot is taken with reduced motion, a light colour scheme, the UTC time zone, the fonts loaded (`document.fonts.ready`), transitions finished, and the caret hidden. Study findings are reader-paced; the tests navigate deliberately to each shot and do not use playback. Record-preview shots, when added, must state and set their own paused time. A shot passes when at most 0.2 percent of its pixels differ (`maxDiffPixelRatio: 0.002`).

**One platform, one image.** Font rasterisation differs between macOS and Linux, so a baseline is valid for one platform only. Playwright names each file for its platform (`...-visual-linux.png`, `...-visual-darwin.png`), and CI compares only the Linux files. The suite runs in the Playwright Noble image that matches the installed Playwright version (`mcr.microsoft.com/playwright:v<version>-noble`), which provides the Python 3.11+ runtime required by the product-data sync scripts and keeps Linux pixels stable. `make visual` uses that image when Docker is running. Without Docker it runs on the host and says so, and its files are then the host's platform only.

**Status.** The `visual` job is required and runs with the other CI checks. CI compares the committed Linux baselines; macOS baselines are not used there.

**Refreshing the Linux baselines.** Run `make visual-update` with Docker running, or dispatch the CI workflow with `update_snapshots` set to true. A dispatched run compares the existing baselines first, then uploads refreshed images even if that comparison fails. Generating baselines never bypasses the required comparison or turns a failed gate green. Review every changed Linux image before committing it. Baselines are evidence of the intended layout, not a way to silence an unexplained failure.

**Changing a baseline.** A pull request that changes how the site looks changes its baselines in the same pull request, and says in its description which images changed and why. Open each changed image and look at it. A change to a baseline is never the way to make a failing test pass by itself: if an image changed and the change was not meant, fix the code. `make visual` prints the failing shots, and the report is in `apps/web/playwright-report` (the `visual-report` artifact in CI).

**Refreshing after a redesign.** `make visual-update` rewrites every baseline in the pinned image. It is for a deliberate change to the look, after the new images have been reviewed. It is not a retry.

**The skeleton is in the shots.** The front page and the item are shot after the app has its content, so the skeleton is not in the baselines. The layout-shift assertion in `smoke.spec.ts` checks the handover.

## Revalidation

The weekly `revalidate` workflow and `make revalidate` run the same checks. The gate's errors fail. Its warnings fail only when they are **new** or **past their review date**. A link check works the same way.

A warning in use is `snapshot_unverified_capture`: a source whose quotes could not be re-read when it was last captured. Each such warning is acknowledged in the study's `research/<id>/verification.json`, in two lists:

- `acknowledged_warnings`: each entry has `code` and `snapshot_id` (which match the warning), `reason`, `acknowledged` and `review_by`.
- `acknowledged_links`: each entry has `url`, `reason`, `acknowledged` and `review_by`. These are the sources that the link checker cannot reach.

`review_by` falls after `acknowledged`, and at most 180 days later. The reason says what was tried and what happened, in words, on the day of the attempt. A reason that says less, such as "unverified", is not accepted by a reviewer.

**To re-read a source and clear its warning.** Capture it again (`scripts/capture_source.py`), check each quote against the capture, and record the result in `verified` with the method. If every quote is found, the snapshot is no longer unverified, and the warning and its acknowledgement are removed in the same change. The notice that `make revalidate` prints for a stale acknowledgement says so.

**To acknowledge a warning that cannot be cleared yet.** Add the entry with the day, a reason and a review date. The owner decides whether a claim that rests on an unverified source stays, and that decision is recorded in the reason. A pull request that adds an acknowledgement says why in its description.

**What the checks do not do.** They do not weaken the gate, and they do not hide a warning. A sixth warning fails the run, even when the other five are acknowledged. `make revalidate` runs the gate itself, so the local check and the weekly run agree.

## Clean-clone check

CI runs every job on a clean runner, so a file that exists only on one machine cannot pass CI unnoticed. `make clean-clone-check` is for a local proof of the same thing before a push, and CI does not use it.

It exports `HEAD` with `git archive` into a temporary directory, then copies over the files that differ from `HEAD` in the working tree: the modified tracked files, and the new files that git does not ignore, so a change that is not committed yet is tested too. It lists the untracked files it copied, because a fresh clone of `HEAD` does not have them until they are committed. It then runs `install`, `lint`, `typecheck`, `test`, `validate-data`, `data-check`, `build` and `size` in that directory, with the lockfiles and the usual npm and uv caches. It prints each step's result and the last lines of a step that fails. Failed step logs are retained at the path printed at exit. The working tree and the repository are not changed. Set `CLEAN_CLONE_KEEP=1` to keep the copy as well as its logs for inspection.

A failure that appears only in the clean copy can reveal a dependency on a private file, generated output, or machine setting. Inspect the retained log to distinguish a missing dependency from a transient failure. Fix the dependency, or declare it in `GENERATED_OUTPUTS` in `scripts/check_docs.py` if the file is generated. Run the clean-copy check separately from other full test suites to avoid competing for browser and CPU resources.

## Monorepo layout

```text
apps/web/e2e/                 Playwright tests, run against vite preview
apps/web/scripts/             postbuild.js (the pages), site-pages.js (their pure builders), render-share-images.js
apps/web/src/catalog/         the front page
apps/web/src/shell/           the frame of every page, routes, head and status
apps/web/src/app/             the item page and its hooks
apps/web/src/features/        illustration, globe, journey, evidence
apps/web/src/data/            pure selectors over a bundle
apps/web/src/contract/        bundle types, zod schema and loader
apps/web/src/styles/          design tokens and global CSS
apps/web/src/test/            test setup and fixtures
apps/web/lighthouserc.json    the Lighthouse CI budgets
packages/validator/src/scv_validator/   the integrity gate: rules, CLI and report
packages/validator/tests/     pytest suites, including the scripts
data/products/<id>/           one folder per item: bundle.json and illustration.svg
data/products/index.json      the catalog list: id, title, subtitle, and the catalog fields, written by the merge script
docs/                         the contract, architecture, catalog standard, decisions, contributing, security, seed evidence
research/<id>/                findings, patches, meta.json and chapters (tracked); raw captures (private)
scripts/                      merge_findings.py, capture_source.py, sync_products.py, new_product.py, check_products.py,
                              check_bundle_size.py, check_docs.py, audit_captures.py, illustrations/
.github/                      workflows, CODEOWNERS, the branch ruleset, Dependabot, the PR and issue templates
.githooks/                    pre-commit and pre-push
CHANGELOG.md                  the site's changelog (Keep a Changelog)
Makefile                      local entry points, one per CI job
```

The app must stay product-agnostic. Nothing in `apps/web/src` may name a product, a part or a supplier, and `naming.node.test.ts` checks it. Everything product-specific comes from a bundle.

Code owners are in `.github/CODEOWNERS`. Workflows, product data, research, docs, scripts, the changelog and the validator all have an owner line.

## Adding a study

This is the walk-through for a new item (a study). Each step names the command to run, from the repository root, and what it should print. A newcomer can follow it without reading the code. The standard the study must meet is [CATALOG.md](CATALOG.md). [CATALOG.md](CATALOG.md#the-quality-bar) lists what a finished study looks like.

Choose an id (letters, digits, `_` or `-`, which is also the folder name) and a catalog number, unique across the catalogue, that a person picks.

1. **Scaffold.** Run `make new-product ID=<id> NUMBER=<n> TITLE="<title>" CATEGORY="<category>"`. It writes `research/<id>/` with `meta.json`, `base.json`, `chapters.json`, `CHANGELOG.md`, `research/<id>/findings/base-patches.json` (empty), `research/<id>/findings/example.json.txt` (a complete example, not merged) and `research/<id>/findings/README.md` (what each file is). It also copies the illustration template to `data/products/<id>/illustration.svg`. A folder with no `bundle.json` is pending, so the catalogue checks skip it until the merge writes its bundle. It prints `scaffolded research/<id>`. It never overwrites a folder.

2. **Registry.** For each maker, retailer and place the study names, search `data/registry/makers.json` and `data/registry/places.json`. If a record exists, name it by its id (`registry_id`). If none exists, add one first, with the next free `mk-` or `pl-` id, a label, a country (an ISO 3166-1 alpha-2 code from `packages/validator/src/scv_validator/iso3166.json`) and, for a place, coordinates and precision. Use `"registry": "local"` with a `registry_reason` only for a one-off entity that has no public record. Run `python3 scripts/check_products.py` after a registry change.

3. **Sources and captures.** For each source, run `python3 scripts/capture_source.py "<url>" --product <id> --source <source-id>`. It stores the bytes and the extracted text under `research/<id>/raw/` (git ignores that folder) and appends one row to `research/<id>/captures.jsonl`. Open the extracted text file it wrote (its name ends in .txt) and find the exact words you will quote. If a capture fails, record the failure in `verification.json`, and do not quote text you have not found in a capture. A host that does not resolve (a fictional study, for example) is refused by the tool and nothing is stored under `research/<id>/raw/`. The merge then checks each snapshot's hash, quote and URL only, and prints that raw verification was skipped; `--require-raw` makes that an error.

4. **Base, findings and meta.** In `research/<id>/base.json`, write the subtitle and the product scope (what was checked and what was not), add the product's node (`kind` `product`, `chain_tier` 0, and an empty `claim_ids`), and set `hero_node_ids` to the hero parts, each a `component` that the findings define. Then write each findings file in `research/<id>/findings/` (for example `frame.json`), using the record keys in [CONTRACT.md](CONTRACT.md). Each snapshot names its capture in `raw_text_path`. Each claim has `premise_claim_ids` and `conflicts_with`, which may be empty lists. Hash each excerpt with `printf '%s' "<excerpt>" | shasum -a 256 | cut -d' ' -f1`, with no trailing newline. List each findings file, in merge order, in `chapters.json` (`findings_files`), and write 6 to 8 chapters there. Write `meta.json`: the summary (one sentence, 20 to 160 characters), the lead claims of each hero part, and `revised_at` when it is set. A part with no known maker needs no claim beyond its listing: its listing claim supports a `part_of` edge to the product, and an `unknown` claim whose statement begins `Unverified:` may sit on the node. An unknown claim needs no citation and draws no line.

5. **Illustration.** Edit `data/products/<id>/illustration.svg` so that each part is one group whose `data-node-id` names a node in your findings, and its id starts with `part-` (see [ILLUSTRATIONS.md](ILLUSTRATIONS.md)). Then run `python3 scripts/illustrations/check_illustration.py --write <id>`. It writes `research/<id>/findings/illustration.json`, the proposed parts, explode offsets and hotspots. The checker writes this file, so do not write it by hand. The first item, `xlab-rs7`, is the one exception: its own generator, `scripts/illustrations/xlab_rs7.py`, writes its findings.

6. **Merge.** Run `python3 -I scripts/merge_findings.py --product <id>`. It writes `data/products/<id>/bundle.json` and rebuilds `data/products/index.json`. It prints every violation with the file it came from, and writes nothing if there is any.

7. **Illustration check.** Run `make illustration-check ID=<id>`. It compares the drawing with the merged bundle, so it needs step 6 first. It must print `ok`.

8. **Gate.** Run `make validate-data`, then `make validate-data VALIDATOR_FLAGS=--strict` before the study is published. Both must exit 0.

9. **Data check.** Run `make data-check`. It rebuilds the bundle and the index in memory, compares them with the committed files, and checks that the study's changelog covers its `revised_at`.

10. **Preview.** Run `make dev` and open the study at a desktop width and at 390 pixels, or build with `SCV_SHARE_IMAGES=1 make build` and serve `apps/web/dist` with `python3 -m http.server 8000 --directory apps/web/dist`, then open `http://localhost:8000/items/<id>/`. Check the keyboard, the journey steps and that no text overflows.

11. **Share image.** `SCV_SHARE_IMAGES=1 make build` writes `apps/web/dist/share/<id>.png`, 1200 by 630. Open it and check that the title, the summary and the numbers fit. The deploy makes the same image.

12. **Changelog.** The scaffold wrote `research/<id>/CHANGELOG.md` with a heading for the day it was made. Replace its line with the entry for this revision: what each source, claim or gap adds, changes or removes, and why. Each heading is a date, and `make data-check` fails when the newest heading is earlier than the day of `revised_at`. Run `make data-check` again.

13. **Gate.** Run `make ci` before the pull request. It is the full gate, in CI's order.

**The three most common failures, and their fixes**

- `orphan: node <id> is not connected to a hero part or the product`. A component has no edge into the study. Add a `part_of` edge from the component to the product, supported by the listing claim that names it. A part with no upstream chain is valid.
- `place <id> has country '<code>', which is not an ISO 3166-1 alpha-2 code` or `L1 place ... label ... must read 'City, Country'`. Use the two-letter code of the country the place is in (`DE`, not `Germany`), and write the label as the country name from `iso3166.json`.
- `id collision in snapshots: <id> is already defined in <file>`. Snapshot ids are unique across `base.json` and every findings file. Rename one of them, and its citations, to a new id.

**Decisions this walk-through relies on**

- **Who writes `illustration.json`.** `check_illustration.py --write` writes it, for every item except `xlab-rs7`, whose generator writes it. Nobody types it.
- **Registry first, or `local`.** Registry first. A `local` entity is a one-off with no public record, and it needs a reason.
- **When the changelog is written.** The scaffold creates it, and step 12 writes the revision's entry. The gate needs the heading to exist, so `make data-check` passes from step 1 onwards, and the entry is written before the study is published.
- **Unknown claims.** CONTRACT.md says every status except `unknown` has a citation, so an `unknown` claim needs none. Its statement begins `Unverified:` (H1), it supports no edge or route (I2), and a part that is unknown is a gap, not a line.
- **The quality bar and acknowledged warnings.** A study is published with no warning from `make validate-data VALIDATOR_FLAGS=--strict`. A warning that cannot be cleared is acknowledged in `verification.json` with its reason, and the owner's decision to publish with it is written into the study's changelog. `xlab-rs7` has no warning now.

## Adding a claim, end to end

A claim is only as good as the excerpt behind it. The bundle keeps short excerpts, not whole pages. The full capture stays in `research/<id>/raw/`, which git does not track.

1. **Capture the source.** From the repository root, run `python3 scripts/capture_source.py "<url>" --product <id> --source <source-id>`. It stores the bytes and the extracted text under `research/<id>/raw/`, and appends a row to `research/<id>/captures.jsonl`. If it fails, record the failure, and do not write a quote you cannot find in a capture.
2. **Choose an exact excerpt.** Copy the text verbatim from the capture's extracted text. Keep it short, far below 20,000 characters, and keep the quote itself at least four non-space characters long.
3. **Add the source and snapshot.** In a findings file, add the source if it is new, with its exact `url`, `kind` and `retrieved_at`. Add a snapshot whose `original_url` equals that URL, whose `content` is the excerpt, whose `sha256` is the hash of that exact content, and whose `raw_text_path` names the capture under `research/<id>/raw/`. The merge checks that the excerpt is a substring of that raw file when the folder is present.

   Hash the excerpt with no trailing newline:

   ```sh
   printf '%s' "$EXCERPT" | shasum -a 256 | cut -d' ' -f1   # macOS
   printf '%s' "$EXCERPT" | sha256sum | cut -d' ' -f1       # Linux
   ```

4. **Add the claim.** Set `subject_id` to the node it describes, and add its id to that node's `claim_ids`. Choose `status` and `scope` as the contract's tier table says. `industry_typical` with `industry_context` makes a `probable` claim, and anything else is `cited`.
5. **Add the citation.** `quote` must be an exact substring of the snapshot content. `locator` says where in the source it sits, for example "Specification table, Frame row".
6. **Attach it where it is used.** Add the claim id to any edge, process, route, chapter or gap that relies on it.
7. **Check the wording.** The statement may say no more than the quote supports. The gate checks that the quote is present, not that the statement follows from it, so read both. Then follow the house style in [CATALOG.md](CATALOG.md#house-style) and [CONTRACT.md](CONTRACT.md#house-style-enforced-by-the-merge-script-not-by-the-gate).
8. **Merge and check.** Run `python3 scripts/merge_findings.py --product <id>`, then `make data-check` and `make validate-data`.
9. **Record the capture.** If the source was re-read, record it in `research/<id>/verification.json` with `verified` set to true and the method. If its quotes could not be found, set `verified` to false, mark its snapshots `web_extraction_unverified` through `base-patches.json` or the findings, and say so in each statement, as [research/README.md](../research/README.md) describes.

## Review checklist

A reviewer checks the following. The PR template repeats the evidence and catalog items when a PR touches a study.

- Does `make ci` pass, or is CI the authority for this change, and does the PR say which?
- Is each new quote an exact substring of its excerpt, and does the excerpt match its raw capture when the capture is at hand?
- Does each statement say no more than its quote, including its scope?
- Is no `probable` claim pinned on a named company, plant or actor?
- Is each `cited` claim's source and locator the ones that say it?
- Are manufacturer assertions and owner anecdotes attributed in the statement?
- Are conflicting sources kept side by side, with `conflicts_with` in both directions?
- Are unsupported places and shipping links left as gaps rather than drawn?
- If a source was not re-read, is it recorded as unverified, and do its statements say so?
- Does a change to a rule come with its test, and does a change to a bundle come with the regenerated files?
- Are the lead claims about the node or an upstream node, and is none of them `unknown`?
- Is the summary one sentence, and does it say no more than the claims?
- Does a revision update `revised_at`, and does it add its entry to `research/<id>/CHANGELOG.md`?
- Does a new decision that changes the design have a record in [DECISIONS.md](DECISIONS.md)?

## Issues

Three forms are in `.github/ISSUE_TEMPLATE/`. Blank issues are off, so a report starts from one of them.

- **Correction to a study.** For a statement that a reader believes is wrong. It asks which study and statement, what the source actually says, and a link to the source. A maintainer re-reads the source, and the correction is made in a pull request that updates the study's changelog.
- **Propose an item.** For an object that could be studied. It asks for the object, why it is worth a study, and the sources a reader already knows of. The catalog number is not asked for, because a maintainer assigns it.
- Security problems are reported as described in [SECURITY.md](SECURITY.md), not in a public issue.

## Generated output

Do not commit generated output: `apps/web/public/products/`, `apps/web/dist/`, `apps/web/coverage/`, `apps/web/playwright-report/`, `apps/web/test-results/` are ignored by git, and the `lighthouse-report/` folder that `make lighthouse` writes is not committed. `make lint-docs` accepts these paths when a fresh checkout does not have them, because `GENERATED_OUTPUTS` in `scripts/check_docs.py` lists them, with the reason for each. A new generated output is added to that list in the same change. `data/products/` is the exception. The bundle, the index and the illustration are generated, but they are committed, because the gate and the app read them and `make data-check` proves they match their inputs.

## Before the first public push

These items are facts about the repository as it is now. Each one needs an owner decision, or an action by the owner, before the repository is public. None of them is decided here, and none of them changes the history.

- [ ] **The owner's purchase and the shop name are published data.** They appear in the product subtitle, the owner's-account claim and the purchase place, in `data/products/` and in the research inputs under `research/`. Keep them only with the owner's written consent. Otherwise remove them from the research inputs, rebuild with `make data-check`, and decide how to handle commits that already contain them.
- [ ] **The commit author email is in the history.** All commits carry the owner's personal address as author and committer. Publishing the history publishes it. Keep it knowingly, or rewrite the history with a no-reply address before the first push.
- [ ] **Commit trailers attribute an AI assistant.** Some commits carry a `Co-Authored-By` trailer for an AI model. Decide whether the public history keeps those trailers.
- [ ] **There is no LICENSE.** No licence is granted until the owner adds one, so nothing may be copied, modified or redistributed on that basis.
- [ ] **`docs/RESEARCH_AGENT_PROMPT.md` is a brief for an automated research job.** It contains no personal data. Decide whether it is published.
- [ ] **The site origin.** The deploy takes the origin from Pages. Enable Pages (source GitHub Actions) before the first deploy, and decide whether the site uses its `github.io` address or a custom domain. Set the custom domain in Pages, not in the workflow. Until a deploy has run, the canonical links, the sitemap and the share images name `http://localhost:4173`, which only a local build makes.
- [ ] **Repository settings** are not in the repository, and must be set by the owner: the branch ruleset from `.github/rulesets/main.json`, Pages source set to GitHub Actions, the `github-pages` environment limited to `main`, secret scanning and push protection, and Dependabot alerts. See [Repository settings](#repository-settings).
