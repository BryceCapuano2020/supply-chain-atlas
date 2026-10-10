# Contributing

This project uses trunk-based development. `main` is the only long-lived branch. It is always green and always deployable.

## Setup

You need Node 22 (see `.nvmrc`), [uv](https://docs.astral.sh/uv/), and `make`.

```sh
make install   # npm ci and uv sync for packages/validator
make hooks     # use the committed hooks in .githooks
npx playwright install chromium   # once per machine, for make e2e
```

## Workflow

1. Branch from `main`. Keep the branch short-lived: a day or two, not a week.
2. Make a small PR with one purpose. If a feature is too big for one PR, split it into steps that each leave `main` working.
3. Run `make ci` before you push. It runs the same checks as CI, with e2e last.
4. Open a PR. CI must pass. When the repository has a remote, set branch protection to require the single `ci-ok` check.
5. Squash merge. The PR title becomes the commit message on `main`, so write it as a conventional commit.

Commit and PR titles use conventional prefixes:

- `feat:` a user-visible feature
- `fix:` a bug fix
- `docs:` documentation only
- `test:` tests only
- `refactor:` a change with no behaviour change
- `chore:` tooling, dependencies or housekeeping
- `ci:` workflows and hooks
- `build:` build configuration

Examples: `feat(globe): draw origin arcs`, `fix(validator): reject empty quotes`.

Do not commit generated output. `apps/web/public/products/`, `dist/`, `coverage/` and `playwright-report/` are ignored.

## Hooks and the gate

`make hooks` points git at `.githooks`.

- **pre-commit** runs fast checks on staged files: Prettier and ESLint for web files, Ruff for Python files, the validator for changed bundles, and the product folder check when `data/products/` changes.
- **pre-push** runs `make lint typecheck test validate-data`.

The hooks are a convenience. CI is the authority, so `make ci` is still worth running before a push.

## Monorepo layout

```
apps/web/                  Vite, React and TypeScript static app
  src/contract/            bundle types, schema and loader
  src/data/                pure selectors over a bundle
  src/features/            bike illustration, globe, journey, evidence
  src/styles/              design tokens and global CSS
packages/validator/        Python package scv_validator: the integrity gate
data/products/<id>/        one folder per product
  bundle.json              the bundle (contract 2.0)
  illustration.svg         the file named by illustration.asset
data/products/index.json   [{id, title, subtitle}], one entry per product folder
scripts/                   sync_products.py, check_products.py and other tools
docs/                      CONTRACT.md (bundle contract), CONTRIBUTING.md
.github/workflows/         CI and Pages deploy
.githooks/                 pre-commit and pre-push
Makefile                   local entry points that mirror CI
```

The app must stay product-agnostic. Nothing in `apps/web/src` may name a product, a part or a supplier. Everything product-specific comes from a bundle.

## Adding a product

1. Create `data/products/<id>/`. The id must match `[A-Za-z0-9][A-Za-z0-9_-]{0,127}`, and the folder name is the id.
2. Write `bundle.json` following [the contract](CONTRACT.md). Set `schema_version` to `"2.0"`.
3. Add the illustration SVG beside it. Each `illustration.parts[].group_id` must be the `id` of an SVG `<g>` in that file.
4. Add `{id, title, subtitle}` to `data/products/index.json`.
5. Run `make validate-data`. Fix every finding.
6. Run `make dev` and check the product in the browser.

Use the actual evidence you have. Where origin or manufacturer information is unknown, add a `gaps[]` entry and an `unknown` claim that says so. Do not fill gaps with plausible text.

## Adding a claim with a captured source

A claim is only as good as the excerpt behind it. The bundle keeps short excerpts, not whole pages, so keep the full capture in a local, uncommitted place (`research/` is ignored).

1. **Capture the source.** Save the page text you read, with its URL and the time you retrieved it.
2. **Choose an exact excerpt.** Copy the text verbatim. Keep it short, far below 20,000 characters.
3. **Hash the excerpt.** Hash the exact string with no trailing newline:

   ```sh
   printf '%s' "$EXCERPT" | shasum -a 256   # macOS; on Linux use sha256sum
   ```

4. **Add the source and snapshot.** If the source is new, add it to `sources` with its exact `url`, `kind` and `retrieved_at`. Add a snapshot whose `original_url` equals that URL, with `content` set to the excerpt and `sha256` set to the hash.
5. **Add the claim.** Set `subject_id` to the node it describes, and add the claim id to that node's `claim_ids`. Choose `status` and `scope`. The tier follows from them: `industry_typical` with `industry_context` is `probable`, anything else is `cited`.
6. **Add the citation.** `quote` must be an exact substring of the snapshot content. `locator` says where in the source it sits, for example "Specification table, Frame row".
7. **Attach it where it is used.** Add the claim id to any edge, chapter or route that relies on it.
8. **Check the wording.** The statement may say no more than the quote supports. The gate checks that the quote is present, not that the statement follows from it, so read both.
9. Run `make validate-data`.

Use the PR evidence checklist. It asks you to confirm that no `probable` claim is pinned on a named company or plant, and that every quote is an exact substring of a captured source.
