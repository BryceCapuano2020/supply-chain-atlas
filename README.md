# Supply Chain Atlas

An evidence-backed study of where one product's parts come from. The first product is the owner's X-LAB RS7 road bike. Its published specifications are a starting point. Individual installed parts and the assembly plant still need inspection or traceability evidence, and the atlas keeps what a source says separate from what is only typical.

The site is a fully static web app with no server. Every line on the map is backed by a claim, a quote and a source. Nothing in `apps/web` names a product: all product facts come from a bundle under `data/products/`.

## Two evidence tiers

- **`cited`**: a source says this about this product or company. Drawn as a solid line.
- **`probable`**: typical for this material or industry, from trade or industry data. It is not confirmed for this bike. Drawn as a dashed line and labelled as probable.

A probable statement cannot be pinned on a named company or plant. The rules are in [the bundle contract](docs/CONTRACT.md).

## How evidence flows

```text
publisher or owner evidence
  → captured excerpt, with its URL, capture time and SHA-256
  → atomic claim with subject, status, scope and tier
  → integrity gate (scv_validator)
  → bundle
  → static site
```

The integrity gate checks that the bundle is internally consistent and that each quote appears in its retained excerpt. It does not establish that a source is accurate, and it cannot prove that a statement follows from its quote. Reviewers still read the sources. Map positions are approximate context, and no shipping route is drawn unless a source supports it.

## Quick start

You need Node 22 (see `.nvmrc`), Python 3.11 or later, [uv](https://docs.astral.sh/uv/), `make`, and [actionlint](https://github.com/rhysd/actionlint) for the workflow lint.

```sh
make install   # npm ci --ignore-scripts and uv sync for packages/validator
make dev       # local dev server for the static app
make ci        # every check that CI runs, in CI order
make hooks     # optional: committed pre-commit and pre-push hooks
make browsers  # once per machine: Chromium for make e2e
```

See [CONTRIBUTING.md](docs/CONTRIBUTING.md) for the trunk workflow, the required checks, the branch ruleset and what each CI job does. Security notes are in [SECURITY.md](docs/SECURITY.md).

## Layout

```text
apps/web/                  Vite, React and TypeScript static app, with Vitest and Playwright tests
packages/validator/        Python package scv_validator: the integrity gate and its tests
data/products/<id>/        bundle.json and its illustration, one folder per product
data/products/index.json   the product list used by the app
scripts/                   build helpers: sync_products.py, check_products.py, check_bundle_size.py
docs/                      CONTRACT.md, CONTRIBUTING.md, SECURITY.md, SEED_EVIDENCE.md
.github/                   CI, CodeQL, the Pages deploy, link report, PR title check, ruleset, CODEOWNERS
.githooks/                 pre-commit and pre-push
Makefile                   local entry points, one per CI job
```

## Roadmap

These are goals, not features that exist yet.

- **Hero sequence.** The illustrated bike pulls apart, and each hero part (frame, groupset, wheelset and tires) flies to its origin on a 3D globe. The chain then plays back from the San Francisco shop to final assembly, the component factory and the raw material.
- **Owner-unit evidence.** Record visible component model numbers and origin labels for the owner's bike, and attach the photographs as owner evidence.
- **Publishing.** Every green commit on `main` is deployed to GitHub Pages by `deploy.yml`.
- **More products.** Add further bundles under `data/products/` without changing the app.
