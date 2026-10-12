# Supply Chain Atlas

The Supply Chain Atlas is a catalog of object studies. Each study traces where the parts of one everyday object come from, with the evidence for every line, and a record of what no source could establish. The first study is Field note 001, the owner's X-LAB RS7 road bicycle, which follows the published build the owner bought and cross-checks it against the maker's own specifications. The site is fully static, with no server. Nothing in the app names a product: every study comes from a bundle in `data/products/`.

## The catalog and a study page

The front page is the **catalog**. It lists the studies in catalog-number order, with the number, the category, the summary, how many parts, sources, cited and probable statements and open questions each one has, and the dates of its research and its last revision. It explains how to read a study, and it sets out the method. Once there are two categories, a reader can filter the list by category. From six studies, a search box and a sort order appear.

Each study has its own page at `items/<id>/`, with its own title, description, canonical link and structured data, and, in a build that renders them, its own social preview image, so a link shared on its own carries that study. On the page:

- **The stage** is the first screen. An illustrated object pulls apart into its parts, while the current finding names what the sources establish—or what remains unknown. A supporting figure shows the relevant places or material chain; for an unknown, the object locator stays available without repeating the answer in a second plate. A step never shows an empty globe.
- **The journey** is reader-paced: choose a part, then move between **Maker & factory** and **Materials** where the study has those findings. Previous and Next name the destination, and each action advances only after the reader chooses it. **Build overview** remains available as an orientation. There is no autoplay or timed tour; the stage stays still until the reader navigates, so each caption can be read at the reader's pace.
- **The evidence** opens with the claims supporting the current finding, including their scope, source and exact quote. Full part evidence and capture details remain available through disclosures.
- **Parts** is a searchable index of components and their listed models, with filters and sorting available under **Refine**.
- **Build differences** compares published values by source and distinguishes the current build from other units and general context.
- **Open questions** are the gaps: what the study could not find out, and what evidence would settle it.
- **The method** explains the marks and counts the sources by kind.

## The four marks

The globe, the chain diagram and the legend use four marks. Each is explained in words, and none is told apart by colour or dash alone.

- **Cited**: a solid orange line. A source says that these two places or companies are linked for this product.
- **Probable**: a dashed ink line. It is typical for the industry and labelled as not confirmed for this product.
- **Company site**: a hollow ring. The maker operates a plant there, and no source says that it made this part. It is not a line.
- **Possible path**: a faint dotted hairline. It is not a recorded shipment. It is drawn only to show how far a located upstream place is from the place of purchase.

[docs/CATALOG.md](docs/CATALOG.md) says what each mark may and may not claim.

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
- **Chromium** for the end-to-end tests and the share images, once per machine (`make browsers`).
- **Lighthouse** (`make lighthouse`) uses the Chromium that `make browsers` installs, so the browser version is the repository's. `CHROME_PATH` overrides it.

```sh
make install   # npm ci --ignore-scripts, and uv sync for packages/validator
make browsers  # once per machine: Chromium for the end-to-end tests and the share images
make dev       # the site on the local dev server
make ci        # every check that CI runs, in CI order (the pull-request checks run only in CI)
make clean-clone-check  # the CI steps on a clean copy of HEAD plus the working tree's changes
```

`make hooks` points git at the committed pre-commit and pre-push hooks. `make help` lists every target, and [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) says what each one runs and how CI uses it.

## Adding an item in five steps

The steps are in [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md#adding-a-study), and the standard that a study must meet is in [docs/CATALOG.md](docs/CATALOG.md).

1. **Scaffold.** `make new-product ID=<id> NUMBER=<n> TITLE="<title>" CATEGORY="<category>"` writes `research/<id>/`. The number is chosen by a person and is unique across the catalog.
2. **Research.** Capture each source, write its findings and the study's `meta.json` (a one-sentence summary and the lead claims), and list the chapters.
3. **Illustrate.** Draw an SVG from `scripts/illustrations/template.svg`, with one group for each part. [docs/ILLUSTRATIONS.md](docs/ILLUSTRATIONS.md) is the standard, and `make illustration-check ID=<id>` checks the drawing.
4. **Merge and check.** `python3 scripts/illustrations/check_illustration.py --write <id>` proposes the hotspots and explode offsets, and `python3 scripts/merge_findings.py --product <id>` writes the bundle. `make data-check` and `make validate-data` must pass.
5. **Review and publish.** Open a pull request with the catalog checklist. CI runs the gate, and the deploy renders the item's page and its share image.

## How data reaches the page

<!-- docs-check: ignore -->
```text
research/<id>/
  base.json, meta.json, findings/*.json, findings/base-patches.json, chapters.json, verification.json
  raw/  (private captures, not in git; optional for the merge)
      │
      │  python3 scripts/merge_findings.py          (pure function of its inputs)
      ▼
data/products/<id>/bundle.json, illustration.svg, data/products/index.json
      │
      │  make validate-data      integrity gate (packages/validator) and the folder check
      │  make data-check         the committed files equal what the scripts build
      ▼
apps/web/public/products/        copied by scripts/sync_products.py at predev and prebuild,
                                 with catalog.json (the derived counts of each study)
      │
      │  vite build, then apps/web/scripts/postbuild.js writes the item pages, sitemap and robots
      │  with SCV_SHARE_IMAGES=1, render-share-images.js draws each share image
      ▼
the static site
```

A new claim starts as a capture of its source (`scripts/capture_source.py`), becomes a finding that quotes the capture, goes through the merge, and reaches the page only when the gate and the determinism check pass. [research/README.md](research/README.md) explains the folders and the capture steps, and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains the app and its routes.

## Recording mode

Add `?record=1` to a study's address to open a recording preview. It is a composition of its own, with no top bar, footer, stage or sections, and starts paused so the reader must press **Play** to begin. The preview follows a fixed timeline from its title card through to a closing card, then loops. `aspect=16x9` (the default) or `aspect=4x5` picks the frame, `t=<ms>` freezes the frame at that time for a capture, and `loop=0` stops on the closing card. Each beat is held for as long as its text takes to read, between 3.5 and 9 seconds, so a walkthrough can be captured with a screen recorder. Native frame capture uses the timeline directly and is unaffected by the paused interactive preview. In the normal study view, findings never advance on a timer.

`make recording ASPECT=16x9` builds the site, serves it, and writes every frame of the recording to `recording/16x9/` as numbered PNGs (use `ASPECT=4x5` for the feed frame, and `FPS=30` for the frame rate). `apps/web/scripts/capture-recording.js` prints the `ffmpeg` command that assembles those frames into an MP4, and with `--encode` it runs that command when ffmpeg is on the PATH.

## Layout

```text
apps/web/                 Vite, React and TypeScript static site, with Vitest, Playwright and Lighthouse CI
apps/web/src/catalog/     the front page
apps/web/src/app/         the study page
apps/web/src/shell/       the frame of every page, the routes and the page head
apps/web/scripts/         postbuild.js and the share images, which the build runs
packages/validator/       Python package scv_validator: the integrity gate and its tests
data/products/<id>/       bundle.json and its illustration, one folder per item
data/products/index.json  the catalog list the app reads
research/                 per-item research: findings, patches, meta.json (tracked); raw captures (private)
scripts/                  new_product.py, merge_findings.py, capture_source.py, sync_products.py,
                          check_products.py, check_bundle_size.py, check_docs.py, check_acknowledged.py,
                          audit_captures.py, illustrations/ (the illustration checker, its geometry, the
                          template and the RS7 generator)
docs/                     CATALOG, CONTRACT, ARCHITECTURE, CONTRIBUTING, DECISIONS, ILLUSTRATIONS, SECURITY,
                          SEED_EVIDENCE, RESEARCH_AGENT_PROMPT
CHANGELOG.md              the site's changelog
.github/                  CI, CodeQL, the Pages deploy, the link and revalidation reports, the PR title check,
                          the branch ruleset, the issue and pull request templates and CODEOWNERS
.githooks/                pre-commit and pre-push
Makefile                  local entry points, one per CI job
```

## Deployment

Every commit on `main` is gated once, by the CI workflow on that commit, and `ci-ok` is the check the branch ruleset requires. When that run succeeds, `.github/workflows/deploy.yml` builds the site for its Pages address, with the share images, smoke-tests the build under the base path (an unknown item must answer 404), and publishes the exact commit it tested to GitHub Pages. A deploy is skipped if `main` has moved on by then. The newer commit's run deploys instead. [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) has the details, and decision ADR-11 in [docs/DECISIONS.md](docs/DECISIONS.md) records why.

The variables that the build reads are these. The deploy sets the first two from GitHub Pages and the third to `1`.

| Variable | Read by | Default | What it does |
| --- | --- | --- | --- |
| `SCV_BASE` | `vite.config.ts`, `postbuild.js` | `/` | The base path of the site: `/` for a user site, `/<repo>/` for a project site. The deploy sets it from Pages. |
| `SCV_SITE_ORIGIN` | `postbuild.js` | `http://localhost:4173`, with a warning | The origin with no path, for example `https://example.org`. Canonical links, `og:url`, `og:image` and the sitemap are built from it and the base path. |
| `SCV_SHARE_IMAGES` | `postbuild.js` | unset | `1` renders the share images into `apps/web/dist/share/` in Chromium. Each item's page names its image only when the file exists. |

The end-to-end tests read `E2E_PORT` (the main preview, 4173 by default), `E2E_SUB_PATH_PORT` (the sub-path build, 4174 by default) and `E2E_BASE_URL` (a server that is already running).

The owner needs to enable three settings once the repository is on GitHub. Pages source must be **GitHub Actions**. The `github-pages` environment must allow deployments from `main` only. The branch ruleset in `.github/rulesets/main.json` must be applied, with the commands in [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md). Secret scanning, push protection and Dependabot alerts are also set in the repository's security settings.

## Versioning and releases

The site, the bundle contract and each study are versioned separately. The site has semantic version tags on commits on `main`, starting at `v0.1.0`. The bundle contract is version 2.2. Each study has a `revised_at` date and its own changelog under `research/<id>/`. [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md#versioning) sets out the rules, and the release checklist is in the same place. [CHANGELOG.md](CHANGELOG.md) records the site's changes.

## Roadmap

These are plans, not features that exist yet.

- **A second item.** Add a folder under `data/products/` and its research under `research/`. The app is already product-agnostic, so the work is the research and the illustration. The test fixture of a second kind of object already exercises the rules.
- **A scheduled research agent.** A job that proposes new or refreshed research as a pull request, for a person to review. Its brief is in [docs/RESEARCH_AGENT_PROMPT.md](docs/RESEARCH_AGENT_PROMPT.md). It is not scheduled.
- **Unverified captures in the page.** The gate reports snapshots whose source could not be re-read as warnings. The weekly revalidation fails only on a warning that is new, or whose acknowledgement has passed its review date, so the known ones are recorded in each study's `verification.json` with a reason. The page does not show them yet. It should mark each such claim as an unverified capture, in words, the way it marks probable claims.

## Licence

This repository has no LICENSE file, so no licence has been granted. All rights are reserved until the owner chooses a licence and adds one. Nothing in this repository may be copied, modified or redistributed on that basis.
