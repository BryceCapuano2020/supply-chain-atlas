# Contributing

This project uses trunk-based development. `main` is the only long-lived branch. Every commit on `main` passes CI, and a green commit on `main` is deployed to GitHub Pages.

## Prerequisites

- **Node 22** (see `.nvmrc`) with npm.
- **Python 3.11 or later** as `python3`. The `scripts/` tools and the web app's `predev` and `prebuild` hooks use it. The merge script and the determinism check need nothing else.
- **[uv](https://docs.astral.sh/uv/) 0.9.28**. CI pins this version and Python 3.14. `packages/validator/uv.lock` fixes the Python dependencies.
- **make**.
- **actionlint 1.7.12** and **shellcheck** for `make lint-actions`: `brew install actionlint shellcheck`.
- **Chromium** for the end-to-end tests: `make browsers`, once per machine.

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

**What a release is.** There is no separate release step. A green commit on `main` is the release. The CI run on that commit is its gate, and when it succeeds, `deploy.yml` builds the site with the Pages base path and deploys that exact commit to the `github-pages` environment. The details are in [How a commit reaches the site](#how-a-commit-reaches-the-site).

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

**CodeQL is not a required check.** `codeql.yml` runs its analysis on pull requests, on `main` and weekly. It is not in `ci-ok` and not in the ruleset, so a CodeQL alert does not block a merge. Its alerts appear under the repository's code scanning results. To make it block, add its check to `needs` of `ci-ok`, or add it to the ruleset as a required check, in the same change.

## How a commit reaches the site

- **Pull requests and the merge queue** run the CI workflow. Its `ci-ok` check is what the ruleset requires.
- **A push to `main`** runs the CI workflow on that commit. Its `ci-ok` check is on the commit. The gate runs once per commit.
- **The deploy** (`deploy.yml`) starts when a CI run finishes. It acts only if that run succeeded on a push to `main`, or on a manual dispatch of CI on `main`. It checks out the exact commit that run tested, and it skips the deploy when `main` has moved on, because the newer commit's own run deploys it.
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

| Target | What it runs |
| --- | --- |
| `make install` | `install-web` and `install-py` |
| `make install-web` | `npm ci --ignore-scripts` for the workspace |
| `make install-py` | `uv sync --locked` for the validator |
| `make dev` | the web app's Vite dev server |
| `make hooks` | points git at `.githooks` |
| `make browsers` | installs Chromium for Playwright |
| `make lint` | `lint-web`, `lint-py`, `lint-actions`, `lint-docs` |
| `make lint-web` | Prettier check and ESLint for `apps/web` |
| `make lint-py` | Ruff check and format for `packages/validator`, then for all of `scripts/` with the validator's configuration |
| `make lint-actions` | `lint-hooks`, then actionlint on `.github/workflows` |
| `make lint-hooks` | shellcheck on `.githooks/*` |
| `make lint-docs` | `scripts/check_docs.py`: every path and `make` target that `README.md` and `docs/*.md` name must exist |
| `make typecheck` | `typecheck-web` (`tsc --noEmit`) and `typecheck-py` (mypy, strict, over the validator and all of `scripts/`) |
| `make typecheck-web` | `npm run typecheck`: `tsc --noEmit` for the app and its Node-side config |
| `make typecheck-py` | mypy, strict, over the validator and all of `scripts/` |
| `make test` | `test-web` (Vitest with coverage) and `test-py` (pytest, then the coverage gate) |
| `make test-web` | `npm run test`: Vitest with coverage, which prints the figures the suite reaches |
| `make test-py` | pytest for the validator and the scripts, then `coverage-py` |
| `make coverage-py` | fails below 95% line coverage of the validator package; prints the scripts' coverage separately |
| `make validate-data` | the integrity gate on every bundle, the product folder check, and the web test fixture |
| `make data-check` | `merge_findings.py --check` and `scripts/illustrations/xlab_rs7.py --check`: rebuilds the bundle, index and illustration in memory and fails if a committed file differs |
| `make build` | `sync_products.py --require-products`, then the production build of `apps/web` |
| `make size` | the gzipped JavaScript budget check, after a build |
| `make e2e` | `build`, then `e2e-run` |
| `make e2e-run` | `npm run e2e`: Playwright, against the existing `apps/web/dist` |
| `make ci` | `lint typecheck test validate-data data-check build size e2e`, in CI order |
| `make help` | the list of every target |

The end-to-end runs take `E2E_PORT` (the main preview, 4173 by default), `E2E_SUB_PATH_PORT` (the sub-path build, 4174 by default) and `E2E_BASE_URL` (to test a server that is already running). Outside CI, a server already listening on a port is reused. CI always starts its own. Pick free ports when another preview is running.

`make size` reads the budgets from the Makefile (`ENTRY_BUDGET_KB` and `TOTAL_BUDGET_KB`) and prints the sizes it measures.

## CI

Workflows are in `.github/workflows/`. CI and `make ci` run the same Makefile targets. There are two deliberate exceptions:

- **actionlint** in the `lint` job uses the pinned raven-actions action for actionlint. `make lint-actions` runs the same actionlint version, 1.7.12, from the local binary.
- **e2e** runs `make e2e-run` on the `web-dist` artifact that the `build` job produced with `make build`. It does not build again. `make ci` builds first and then runs the same `e2e-run`. The sub-path project in `apps/web/playwright.config.ts` syncs the product data and builds its own copy, so `e2e-run` needs nothing from the checkout but the dist.

| Job | Runs | Notes |
| --- | --- | --- |
| `lint` | `make lint-web lint-py lint-docs lint-hooks`, then actionlint | Ruff for `scripts/` uses the validator's configuration |
| `typecheck` | `make typecheck` | Includes mypy over `scripts/` |
| `test-web` | `make test-web` | Coverage is uploaded as `web-coverage` |
| `test-validator` | `make test-py` | Enforces the 95% floor on the validator package |
| `data` | `make validate-data`, then `make data-check` | Fails when no bundle is found, or when a committed bundle, index or illustration differs from what the scripts build. It runs without the private raw captures, which a fresh clone does not have |
| `build` | `make build size` | Uploads `web-dist`. It fails if the upload finds no files |
| `e2e` | `make e2e-run` on the `web-dist` artifact | Playwright on `vite preview`, with the same build that passed `build`. The report is uploaded on failure |
| `dependency-review` | Pull requests only | Blocks high-severity advisories and licences outside the allow list |
| `ci-ok` | Requires every job above to pass | The required check. A skipped job passes only when it is `dependency-review` on a non-PR event |

The Pages build is checked by its own smoke test in `deploy.yml`, before the upload. It serves `dist` under the base path and fails the deploy unless the index page, a hashed script and the product index (`apps/web/dist/products/index.json`) all answer 200.

Other workflows:

- `codeql.yml`: CodeQL for JavaScript/TypeScript and Python, on pull requests, on `main`, and weekly. It is not a required check, as described above.
- `pr-title.yml`: the Conventional Commits check, required by the ruleset.
- `links.yml`: a weekly, report-only check that the source URLs in the bundles still answer. It opens no issue and is not required. The report is the `link-report` artifact.
- `deploy.yml`: the Pages deployment, described above.

**Adding a CI job.** Every new job must be added to `needs` of `ci-ok` in `.github/workflows/ci.yml`. A job that is not listed is not enforced. The comment at the top of that file says the same.

**Coverage that is reported, not gated.** The validator package has a 95% line floor, enforced by `make coverage-py`. The repository scripts are measured and printed, and no number gates them. Their coverage is informational.

## Bundle size budget

`make size` checks the gzipped JavaScript against two budgets, `ENTRY_BUDGET_KB` (the entry script and its preloads) and `TOTAL_BUDGET_KB` (all JavaScript). Both are set in the Makefile. Set them from a measured build, and raise a budget in the same PR that causes the growth, with the reason. The measured sizes are the output of `make size` after `make build`, not a number in this document.

## Monorepo layout

```text
apps/web/e2e/                 Playwright tests, run against vite preview
apps/web/src/contract/        bundle types, zod schema and loader
apps/web/src/data/            pure selectors over a bundle
apps/web/src/features/        illustration, globe, journey, evidence
apps/web/src/app/             the product page and its hooks
apps/web/src/styles/          design tokens and global CSS
apps/web/src/test/            test setup and fixtures
packages/validator/src/scv_validator/   the integrity gate: rules, CLI and report
packages/validator/tests/     pytest suites, including the scripts
data/products/<id>/           one folder per product: bundle.json and illustration.svg
data/products/index.json      [{id, title, subtitle}], written by the merge script
docs/                         the contract, architecture, decisions, contributing, security, seed evidence
research/<id>/                findings, patches and chapters (tracked); raw captures (private)
scripts/                      merge_findings.py, capture_source.py, sync_products.py, check_products.py,
                              check_bundle_size.py, check_docs.py, audit_captures.py, illustrations/
.github/                      workflows, CODEOWNERS, the branch ruleset, Dependabot and the PR template
.githooks/                    pre-commit and pre-push
Makefile                      local entry points, one per CI job
```

The app must stay product-agnostic. Nothing in `apps/web/src` may name a product, a part or a supplier. Everything product-specific comes from a bundle.

Code owners are in `.github/CODEOWNERS`. Workflows, product data and the validator all have an owner line.

## Adding a product

A product is a research folder, a bundle and an illustration. The app needs no change.

1. **Research folder.** Create `research/<id>/` with `base.json` (a schema 2.0 bundle that may start empty), `findings/` and `chapters.json`. The id must match `[A-Za-z0-9][A-Za-z0-9_-]{0,127}`, and the folder name is the id. `chapters.json` lists the findings files in merge order and holds 6 to 8 study chapters. [research/README.md](../research/README.md) describes each file.
2. **Illustration.** Write a generator in `scripts/illustrations/`, following `scripts/illustrations/xlab_rs7.py`, or draw an SVG by hand. Either way the file has one `<g>` per part, with a unique `id`, and a `viewBox` that matches the `view_box` in the findings. The file may not contain `script`, `foreignObject`, event-handler attributes or external `href`s. A generator writes its SVG to `data/products/<id>/illustration.svg` and its findings JSON to `research/<id>/findings/illustration.json`, and it gets a `--check` mode like the RS7 generator's. Add that mode to `make data-check` in the same change.
3. **Findings.** Add the sources, snapshots, nodes, claims and edges as described below. Each hero part is a node of kind `component`, listed in `hero_node_ids`.
4. **Merge.** Run `python3 scripts/merge_findings.py --product <id>`. The script writes `data/products/<id>/bundle.json` and rebuilds `data/products/index.json`, which then lists the product. It fails with every violation it finds.
5. **Check.** Run `make data-check` and `make validate-data`. Fix every finding. Run `make dev` and check the product in the browser.
6. **Index.** The index is written by the merge script, so there is no index entry to add by hand. `scripts/check_products.py` fails if it is out of step with the folders.

Use the actual evidence you have. Where origin or manufacturer information is unknown, add a gap, a question of at most 60 characters, and an `unknown` claim that says so. Do not fill gaps with plausible text.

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

Do not commit generated output: `apps/web/public/products/`, `apps/web/dist/`, `apps/web/coverage/`, `apps/web/playwright-report/` and `apps/web/test-results/` are ignored. `data/products/` is the exception. The bundle, the index and the illustration are generated, but they are committed, because the gate and the app read them and `make data-check` proves they match their inputs.

## Before the first public push

These items are facts about the repository as it is now. Each one needs an owner decision, or an action by the owner, before the repository is public. None of them is decided here, and none of them changes the history.

- [ ] **The owner's purchase and the shop name are published data.** They appear in the product subtitle, the owner's-account claim and the purchase place, in `data/products/` and in the research inputs under `research/`. Keep them only with the owner's written consent. Otherwise remove them from the research inputs, rebuild with `make data-check`, and decide how to handle commits that already contain them.
- [ ] **The commit author email is in the history.** All commits carry the owner's personal address as author and committer. Publishing the history publishes it. Keep it knowingly, or rewrite the history with a no-reply address before the first push.
- [ ] **Commit trailers attribute an AI assistant.** Some commits carry a `Co-Authored-By` trailer for an AI model. Decide whether the public history keeps those trailers.
- [ ] **There is no LICENSE.** No licence is granted until the owner adds one, so nothing may be copied, modified or redistributed on that basis.
- [ ] **`docs/RESEARCH_AGENT_PROMPT.md` is a brief for an automated research job.** It contains no personal data. Decide whether it is published.
- [ ] **Repository settings** are not in the repository, and must be set by the owner: the branch ruleset from `.github/rulesets/main.json`, Pages source set to GitHub Actions, the `github-pages` environment limited to `main`, secret scanning and push protection, and Dependabot alerts. See [Repository settings](#repository-settings).
