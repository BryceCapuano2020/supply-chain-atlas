# Supply Chain Atlas

Supply Chain Atlas is an evidence-backed study of where one product's parts come from. Its first product is the owner's X-LAB RS7 road bike, and the study follows the published build the owner bought, cross-checked against the maker's own specifications. Every line the page draws is backed by a claim, a quote from a named source, and an excerpt fingerprint, and anything that is only typical for the industry is kept visibly apart from what a source says about this bike. The site is fully static, with no server, and it is generic: nothing in the app names a product, and everything product-specific comes from a bundle in `data/products/`.

## What the page shows

The first screen is the **stage**. An illustrated bike pulls apart into its parts, and the globe shows where each hero part comes from. The **journey** plays back through the chain: the shop, the assembly, the component maker and its sites, and the raw material. Each step has a caption made only of claim statements, and the journey waits for the reader to press play.

Each caption opens the **evidence drawer**, which lists the claims behind the step with their tier, status, quote, locator, source link and the excerpt's fingerprint and capture date. The **ledger** is a searchable index of components with a count of each tier. **Where the listings disagree** is shown as conflict pairs, with the two disputed values side by side. **Open questions** are the gaps: what the study could not find out, and what evidence would settle it. The **method** page explains the marks and counts the sources by kind.

## The four marks

The globe and the legend use four marks. Each is explained in words, and none is told apart by colour or dash alone.

- **Cited**: a solid orange line. A source ties these two places together for this product or these companies.
- **Probable**: a dashed ink line. It is typical for the industry, not confirmed for this bike.
- **Company site**: a hollow ring. The maker operates a plant there, and no source says it made this part. It is not a line.
- **Possible path**: a faint dotted hairline. It is not a recorded shipment. It is drawn only to show distance from a located upstream place to the place of purchase.

## Evidence method

1. **Every line has a claim.** A claim is one statement with a subject, a status, a scope and a tier. An edge or route is drawn only where its claims exist, and its tier is `cited` only when every claim behind it is cited.
2. **Every claim has a quote.** A quote is a short exact passage from a named source, with a locator a reader can follow, such as a table row or a heading.
3. **The source's excerpt is fingerprinted.** Each excerpt has a SHA-256 hash of its exact text and the time it was captured, so a reader can check the quote against a copy they hold.
4. **Scope is kept honest.** A published specification says what was published for a build. Only physical inspection or a serial-number trace says what an individual unit contains. Industry figures never describe a named company or plant.
5. **Gaps are gaps.** An unlocated plant, an unnamed maker or an inaccessible source is a question on the page, never a guess.

The integrity gate checks that the bundle is internally consistent and that each quote appears in its excerpt. It does not check that a source is accurate, and it cannot prove that a statement follows from its quote. Reviewers still open the sources. The rules are in [docs/CONTRACT.md](docs/CONTRACT.md).

## Quick start

Prerequisites, with the versions CI uses:

- **Node 22** (`.nvmrc`), with npm.
- **Python 3.11 or later** as `python3`, for the repository scripts. CI runs the validator on Python 3.14.
- **[uv](https://docs.astral.sh/uv/) 0.9.28**, which manages the validator's dependencies from `packages/validator/uv.lock`.
- **make**.
- **[actionlint](https://github.com/rhysd/actionlint) 1.7.12** and **shellcheck** for `make lint-actions` (`brew install actionlint shellcheck`).
- **Chromium** for the end-to-end tests, once per machine (`make browsers`).

```sh
make install   # npm ci --ignore-scripts, and uv sync for packages/validator
make browsers  # once per machine: Chromium for the end-to-end tests
make dev       # the static app on the local dev server
make ci        # every make-based check that CI runs, in CI order (the pull-request checks run only in CI)
```

`make hooks` points git at the committed pre-commit and pre-push hooks. `make help` lists every target, and [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) says what each one runs and how CI uses it.

## How data reaches the page

<!-- docs-check: ignore -->
```text
research/<id>/
  base.json, findings/*.json, findings/base-patches.json, chapters.json
  raw/  (private captures, not in git; optional for the merge)
      │
      │  python3 scripts/merge_findings.py          (pure function of its inputs)
      ▼
data/products/<id>/bundle.json, illustration.svg, data/products/index.json
      │
      │  make validate-data      integrity gate (packages/validator) and the folder check
      │  make data-check         the committed files equal what the scripts build
      ▼
apps/web/public/products/        copied by scripts/sync_products.py at predev and prebuild
      │
      │  vite build, then GitHub Pages
      ▼
the static site
```

A new claim starts as a capture of its source (`scripts/capture_source.py`), becomes a finding that quotes the capture, goes through the merge, and reaches the page only when the gate and the determinism check pass. [research/README.md](research/README.md) explains the folders and the capture steps, and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains the app.

## Recording mode

Add `?record=1` to the page address to hide the top bar, the footer and the sections below the stage. The journey starts by itself and loops, holding each step for five seconds, so a walkthrough can be captured with a screen recorder. Without the flag the journey starts paused and holds each step for six seconds once it is playing.

## Layout

```text
apps/web/                 Vite, React and TypeScript static app, with Vitest and Playwright tests
packages/validator/       Python package scv_validator: the integrity gate and its tests
data/products/<id>/       bundle.json and its illustration, one folder per product
data/products/index.json  the product list the app reads
research/                 per-product research: findings and patches (tracked), raw captures (private)
scripts/                  merge_findings.py, capture_source.py, sync_products.py, check_products.py,
                          check_bundle_size.py, check_docs.py, audit_captures.py, illustrations/
                          (the RS7 illustration generator)
docs/                     CONTRACT, ARCHITECTURE, DECISIONS, CONTRIBUTING, SECURITY, SEED_EVIDENCE,
                          RESEARCH_AGENT_PROMPT
.github/                  CI, CodeQL, the Pages deploy, the link report, the PR title check, the
                          branch ruleset and CODEOWNERS
.githooks/                pre-commit and pre-push
Makefile                  local entry points, one per CI job
```

## Deployment

Every commit on `main` is gated once, by the CI workflow on that commit, and `ci-ok` is the check the branch ruleset requires. When that run succeeds, `.github/workflows/deploy.yml` builds the site with the Pages base path, smoke-tests the build under that path, and publishes the exact commit it tested to GitHub Pages. A deploy is skipped if `main` has moved on by then. The newer commit's run deploys instead. [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) has the details, and decision ADR-11 in [docs/DECISIONS.md](docs/DECISIONS.md) records why.

The owner needs to enable three settings once the repository is on GitHub. Pages source must be **GitHub Actions**. The `github-pages` environment must allow deployments from `main` only. The branch ruleset in `.github/rulesets/main.json` must be applied, with the commands in [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md). Secret scanning, push protection and Dependabot alerts are also set in the repository's security settings.

## Roadmap

These are plans, not features that exist yet.

- **A second product.** Add a folder under `data/products/` and its research under `research/`. The app is already product-agnostic, so the work is the research and the illustration.
- **A scheduled research agent.** A job that proposes new or refreshed research as a pull request, for a person to review. Its brief is in [docs/RESEARCH_AGENT_PROMPT.md](docs/RESEARCH_AGENT_PROMPT.md). It is not scheduled.
- **An unverified-capture marker in the UI.** The gate already reports snapshots whose source could not be re-read as warnings. The app does not show them yet. The page should mark each such claim as an unverified capture, in words, the way it marks probable claims.

## Licence

This repository has no LICENSE file, so no licence has been granted. All rights are reserved until the owner chooses a licence and adds one. Nothing in this repository may be copied, modified or redistributed on that basis.
