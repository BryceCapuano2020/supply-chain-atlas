# Contributing

This project uses trunk-based development. `main` is the only long-lived branch. Every commit on `main` passes CI, and a green commit on `main` is deployed to GitHub Pages.

## Prerequisites

- **Node 22** (see `.nvmrc`) with npm.
- **Python 3.11 or later** as `python3`. The `scripts/` tools and the web app's `predev` and `prebuild` hooks use it. The merge script and the determinism check need nothing else.
- **[uv](https://docs.astral.sh/uv/) 0.9.28**. CI pins this version and Python 3.14. `packages/validator/uv.lock` fixes the Python dependencies.
- **make**.
- **actionlint 1.7.12** for `make lint-actions`: `brew install actionlint`.

## Setup

```sh
make install   # npm ci --ignore-scripts, and uv sync for packages/validator
make hooks     # point git at the committed hooks in .githooks
make browsers  # once per machine: Chromium for make e2e (Playwright's download is never run by npm ci)
```

`make install` and CI pass `--ignore-scripts` to `npm ci`, so dependency install scripts do not run. The web app's `predev` and `prebuild` hooks still run, because they are not install scripts.

## Workflow

1. Branch from `main`. Keep the branch short-lived: a day or two, not a week.
2. Make a small PR with one purpose. If a feature is too big for one PR, split it into steps that each leave `main` working.
3. Run `make ci` before you push. It is the full gate, in the same order as CI.
4. Open a PR. Both required checks must pass: `ci-ok` and `pr-title`.
5. Squash merge. The PR title becomes the commit message on `main`, so the title must follow the rule below.

**What a release is.** There is no separate release step. A green commit on `main` is the release. `deploy.yml` runs the full CI workflow on that exact commit, then builds the site with the Pages base path and deploys it to the `github-pages` environment. A run from any other branch can pass the gate, but the build and deploy steps only run on `main`.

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

**Pages.** Settings, Pages, Source: **GitHub Actions**.

**Deployment branch policy.** Settings, Environments, `github-pages`, Deployment branches: **Selected branches**, and select `main` only.

**Security.** Enable secret scanning, push protection and Dependabot alerts. See [SECURITY.md](SECURITY.md).

## Hooks and the gate

`make hooks` points git at `.githooks`.

- **pre-commit** checks the staged content, not the working tree. Unstaged edits neither hide a problem nor block a commit. It runs Prettier and ESLint (with `--max-warnings 0`) on staged web files, Ruff with the validator's configuration on staged Python files, the validator on staged bundles, and the product folder check when `data/products/` changes.
- **pre-push** runs `make typecheck validate-data data-check`.
- **`make ci`** is the full gate. CI runs the same targets.

The hooks are a convenience. CI is the authority: a commit that skips the hooks with `--no-verify` still has to pass CI.

## Make targets

| Target | What it runs |
| --- | --- |
| `make install` | `npm ci --ignore-scripts` and `uv sync --locked` for the validator |
| `make dev` | the web app's Vite dev server |
| `make hooks` | points git at `.githooks` |
| `make browsers` | installs Chromium for Playwright |
| `make lint` | `lint-web`, `lint-py`, `lint-actions` |
| `make lint-web` | Prettier check and ESLint for `apps/web` |
| `make lint-py` | Ruff check and format for `packages/validator`, then for all of `scripts/` with the validator's configuration |
| `make lint-actions` | actionlint on `.github/workflows` |
| `make typecheck` | `typecheck-web` (`tsc --noEmit`) and `typecheck-py` (mypy, strict, over the validator and all of `scripts/`) |
| `make test` | `test-web` (Vitest with coverage) and `test-py` (pytest, then the coverage gate) |
| `make test-py` | pytest for the validator and the scripts, then `coverage-py` |
| `make coverage-py` | fails below 95% line coverage of the validator package; prints the scripts' coverage separately |
| `make validate-data` | the integrity gate on every bundle, the product folder check, and the web test fixture |
| `make data-check` | `merge_findings.py --check` and `illustrations/xlab_rs7.py --check`: rebuilds the bundle, index and illustration in memory and fails if a committed file differs |
| `make build` | `sync_products.py --require-products`, then the production build of `apps/web` |
| `make size` | the gzipped JavaScript budget check, after a build |
| `make e2e` | `build`, then Playwright against `vite preview` (`e2e-run` runs the tests alone) |
| `make ci` | `lint typecheck test validate-data data-check build size e2e`, in CI order |
| `make help` | the list of the main targets |

## CI

Workflows are in `.github/workflows/`. Each CI job calls one Makefile target, so CI and `make ci` cannot drift. The one exception is actionlint, which the `lint` job runs through the pinned action.

| Job | Runs | Notes |
| --- | --- | --- |
| `lint` | `make lint-web lint-py`, then actionlint | Ruff for `scripts/` uses the validator's configuration |
| `typecheck` | `make typecheck` | Includes mypy over `scripts/` |
| `test-web` | `make test-web` | Coverage is uploaded as `web-coverage` |
| `test-validator` | `make test-py` | Enforces the 95% floor on the validator package |
| `data` | `make validate-data`, then `make data-check` | Fails when no bundle is found, or when a committed bundle, index or illustration differs from what the scripts build. It runs without the private raw captures, which a fresh clone does not have |
| `build` | `make build size` | Uploads `web-dist`. It fails if the upload finds no files |
| `e2e` | `make e2e-run` on the `web-dist` artifact | Playwright on `vite preview`, with the same build that passed `build`. The report is uploaded on failure |
| `dependency-review` | Pull requests only | Blocks high-severity advisories and licences outside the allow list |
| `ci-ok` | Requires every job above to pass | The required check. A skipped job passes only when it is `dependency-review` on a non-PR event |

Other workflows:

- `codeql.yml`: CodeQL for JavaScript/TypeScript and Python, on pull requests, on `main`, and weekly.
- `pr-title.yml`: the Conventional Commits check, required by the ruleset.
- `links.yml`: a weekly, report-only check that the source URLs in the bundles still answer. It opens no issue and is not required. The report is the `link-report` artifact.
- `deploy.yml`: the Pages deployment, described above.

**Adding a CI job.** Every new job must be added to `needs` of `ci-ok` in `.github/workflows/ci.yml`. A job that is not listed is not enforced. The comment at the top of that file says the same.

## Bundle size budget

`make size` checks the gzipped JavaScript against two budgets, `ENTRY_BUDGET_KB` and `TOTAL_BUDGET_KB`, which are set in the Makefile. Set them from a measured build. Raise a budget in the same PR that causes the growth, and say why.

## Monorepo layout

```text
apps/web/                    Vite, React and TypeScript static app
  e2e/                       Playwright tests, run against vite preview
  src/contract/              bundle types, zod schema and loader
  src/data/                  pure selectors over a bundle
  src/features/              illustration, globe, journey, evidence
  src/app/                   the product page and its hooks
  src/styles/                design tokens and global CSS
  src/test/                  test setup and fixtures
packages/validator/          Python package scv_validator: the integrity gate
  src/scv_validator/         rules, CLI and report
  tests/                     pytest suites, including the scripts
data/products/<id>/          one folder per product
  bundle.json                the bundle (contract 2.0), written by the merge script
  illustration.svg           the file named by illustration.asset
data/products/index.json     [{id, title, subtitle}], written by the merge script
docs/                        the contract, architecture, decisions, contributing, security, seed evidence
research/<id>/               findings, patches and chapters (tracked); raw captures (private)
scripts/                     merge_findings.py, capture_source.py, sync_products.py, check_products.py,
                             check_bundle_size.py, audit_captures.py, illustrations/
.github/                     workflows, CODEOWNERS, the branch ruleset, Dependabot and the PR template
.githooks/                   pre-commit and pre-push
Makefile                     local entry points, one per CI job
```

The app must stay product-agnostic. Nothing in `apps/web/src` may name a product, a part or a supplier. Everything product-specific comes from a bundle.

Code owners are in `.github/CODEOWNERS`. Workflows, product data and the validator all have an owner line.

## Adding a product

A product is a research folder, a bundle and an illustration. The app needs no change.

1. **Research folder.** Create `research/<id>/` with `base.json` (a schema 2.0 bundle that may start empty), `findings/` and `chapters.json`. The id must match `[A-Za-z0-9][A-Za-z0-9_-]{0,127}`, and the folder name is the id. `chapters.json` lists the findings files in merge order and holds 6 to 8 study chapters. [research/README.md](../research/README.md) describes each file.
2. **Illustration.** Write a generator in `scripts/illustrations/`, following `xlab_rs7.py`, or draw an SVG by hand. Either way the file has one `<g>` per part, with a unique `id`, and a `viewBox` that matches the `view_box` in the findings. The file may not contain `script`, `foreignObject`, event-handler attributes or external `href`s. A generator writes its SVG to `data/products/<id>/illustration.svg` and its findings JSON to `research/<id>/findings/illustration.json`, and it gets a `--check` mode like the RS7 generator's. Add that mode to `make data-check` in the same change.
3. **Findings.** Add the sources, snapshots, nodes, claims and edges as described below. Each hero part is a node of kind `component`, listed in `hero_node_ids`.
4. **Merge.** Run `python3 scripts/merge_findings.py --product <id>`. The script writes `data/products/<id>/bundle.json` and rebuilds `data/products/index.json`, which then lists the product. It fails with every violation it finds.
5. **Check.** Run `make data-check` and `make validate-data`. Fix every finding. Run `make dev` and check the product in the browser.
6. **Index.** The index is written by the merge script, so there is no index entry to add by hand. `scripts/check_products.py` fails if it is out of step with the folders.

Use the actual evidence you have. Where origin or manufacturer information is unknown, add a gap, a question of at most 60 characters, and an `unknown` claim that says so. Do not fill gaps with plausible text.

## Adding a claim, end to end

A claim is only as good as the excerpt behind it. The bundle keeps short excerpts, not whole pages. The full capture stays in `research/<id>/raw/`, which git does not track.

1. **Capture the source.** From the repository root, run `python3 scripts/capture_source.py "<url>" --product <id> --source <source-id>`. It stores the bytes and the extracted text under `raw/`, and appends a row to `captures.jsonl`. If it fails, record the failure, and do not write a quote you cannot find in a capture.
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
7. **Check the wording.** The statement may say no more than the quote supports. The gate checks that the quote is present, not that the statement follows from it, so read both. Then follow the house style in [CONTRACT.md](CONTRACT.md#house-style-enforced-by-the-merge-script-not-by-the-gate).
8. **Merge and check.** Run `python3 scripts/merge_findings.py --product <id>`, then `make data-check` and `make validate-data`.
9. **Record the capture.** If the source was re-read, record it in `research/<id>/verification.json` with `verified` set to true and the method. If its quotes could not be found, set `verified` to false, mark its snapshots `web_extraction_unverified` through `base-patches.json` or the findings, and say so in each statement, as [research/README.md](../research/README.md) describes.

## Review checklist

A reviewer checks the following. The PR template repeats the evidence items when a PR touches a bundle.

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
- Does a new decision that changes the design have a record in [DECISIONS.md](DECISIONS.md)?

## Generated output

Do not commit generated output: `apps/web/public/products/`, `dist/`, `coverage/`, `playwright-report/` and `test-results/` are ignored. `data/products/` is the exception. The bundle, the index and the illustration are generated, but they are committed, because the gate and the app read them and `make data-check` proves they match their inputs.
