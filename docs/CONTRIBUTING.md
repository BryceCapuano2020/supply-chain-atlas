# Contributing

This project uses trunk-based development. `main` is the only long-lived branch. Every commit on `main` passes CI, and a green commit on `main` is deployed to GitHub Pages.

## Prerequisites

- **Node 22** (see `.nvmrc`) with npm.
- **Python 3.11 or later** as `python3`. The `scripts/` tools and the web app's `predev` and `prebuild` hooks use it.
- **[uv](https://docs.astral.sh/uv/)**. CI pins uv 0.9.28 and Python 3.14. `packages/validator/uv.lock` fixes the Python dependencies.
- **make**.
- **actionlint** for `make lint-actions`: `brew install actionlint`.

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
- **pre-push** runs `make typecheck validate-data`.
- **`make ci`** is the full gate. CI runs the same targets.

The hooks are a convenience. CI is the authority: a commit that skips the hooks with `--no-verify` still has to pass CI.

## Make targets

| Target | What it runs |
| --- | --- |
| `make install` | `npm ci --ignore-scripts` and `uv sync --locked` |
| `make lint` | `lint-web`, `lint-py`, `lint-actions` |
| `make lint-web` | Prettier check and ESLint for `apps/web` |
| `make lint-py` | Ruff check and format for `packages/validator`, then for `scripts/` with the validator's configuration |
| `make lint-actions` | actionlint on `.github/workflows` |
| `make typecheck` | `typecheck-web` (`tsc --noEmit`) and `typecheck-py` (mypy, strict) |
| `make test` | `test-web` (Vitest with coverage) and `test-py` (pytest with a coverage floor) |
| `make validate-data` | The integrity gate on every bundle, the product folder check, and the web test fixture when it exists |
| `make build` | The production build of `apps/web` |
| `make size` | The gzipped JavaScript budget check, after a build |
| `make e2e` | `build`, then Playwright against `vite preview` |
| `make ci` | Everything above, in CI order |

## CI

Workflows are in `.github/workflows/`. Each CI job calls one Makefile target, so CI and `make ci` cannot drift.

| Job | Runs | Notes |
| --- | --- | --- |
| `lint` | `make lint-web lint-py`, then actionlint | Ruff for `scripts/` uses the validator's configuration |
| `typecheck` | `make typecheck` | |
| `test-web` | `make test-web` | Coverage is uploaded as `web-coverage` |
| `test-validator` | `make test-py` | |
| `data` | `make validate-data` | Fails when no bundle is found |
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
  src/features/              bike illustration, globe, journey, evidence
  src/styles/                design tokens and global CSS
  src/test/                  test setup and fixtures
packages/validator/          Python package scv_validator: the integrity gate
  src/scv_validator/         rules, CLI and report
  tests/                     pytest suites
data/products/<id>/          one folder per product
  bundle.json                the bundle (contract 2.0)
  illustration.svg           the file named by illustration.asset
data/products/index.json     [{id, title, subtitle}], one entry per product folder
docs/                        CONTRACT.md (bundle contract), CONTRIBUTING.md, SECURITY.md, SEED_EVIDENCE.md
research/                    local source research. Raw captures are ignored; curated findings are tracked
scripts/                     sync_products.py, check_products.py, check_bundle_size.py and capture tools
.github/                     workflows, CODEOWNERS, the branch ruleset, Dependabot and the PR template
.githooks/                   pre-commit and pre-push
Makefile                     local entry points, one per CI job
```

The app must stay product-agnostic. Nothing in `apps/web/src` may name a product, a part or a supplier. Everything product-specific comes from a bundle.

Code owners are in `.github/CODEOWNERS`. Workflows, product data and the validator all have an owner line.

## Adding a product

1. Create `data/products/<id>/`. The id must match `[A-Za-z0-9][A-Za-z0-9_-]{0,127}`, and the folder name is the id.
2. Write `bundle.json` following [the contract](CONTRACT.md). Set `schema_version` to `"2.0"`.
3. Add the illustration SVG beside it. Each `illustration.parts[].group_id` must be the `id` of an SVG `<g>` in that file. The SVG's `viewBox` must match `illustration.view_box`, and the file may not contain `script`, `foreignObject`, event-handler attributes or external `href`s.
4. Add `{id, title, subtitle}` to `data/products/index.json`.
5. Run `make validate-data`. Fix every finding.
6. Run `make dev` and check the product in the browser.

Use the actual evidence you have. Where origin or manufacturer information is unknown, add a `gaps[]` entry and an `unknown` claim that says so. Do not fill gaps with plausible text.

## Adding a claim with a captured source

A claim is only as good as the excerpt behind it. The bundle keeps short excerpts, not whole pages. Keep the full capture in `research/`, where raw captures are ignored by git.

1. **Capture the source.** Save the page text you read, with its URL and the time you retrieved it.
2. **Choose an exact excerpt.** Copy the text verbatim. Keep it short, far below 20,000 characters.
3. **Hash the excerpt.** Hash the exact string with no trailing newline, and keep only the hash:

   ```sh
   printf '%s' "$EXCERPT" | shasum -a 256 | cut -d' ' -f1   # macOS
   printf '%s' "$EXCERPT" | sha256sum | cut -d' ' -f1       # Linux
   ```

4. **Add the source and snapshot.** If the source is new, add it to `sources` with its exact `url`, `kind` and `retrieved_at`. Add a snapshot whose `original_url` equals that URL, with `content` set to the excerpt and `sha256` set to the hash.
5. **Add the claim.** Set `subject_id` to the node it describes, and add the claim id to that node's `claim_ids`. Choose `status` and `scope`. The tier follows from them: `industry_typical` with `industry_context` is `probable`, anything else is `cited`.
6. **Add the citation.** `quote` must be an exact substring of the snapshot content. `locator` says where in the source it sits, for example "Specification table, Frame row".
7. **Attach it where it is used.** Add the claim id to any edge, chapter or route that relies on it.
8. **Check the wording.** The statement may say no more than the quote supports. The gate checks that the quote is present, not that the statement follows from it, so read both.
9. Run `make validate-data`.

Use the PR evidence checklist. It asks you to confirm that no `probable` claim is pinned on a named company or plant, and that every quote is an exact substring of the excerpt in its bundle.

## Generated output

Do not commit generated output: `apps/web/public/products/`, `dist/`, `coverage/`, `playwright-report/` and `test-results/` are ignored.
