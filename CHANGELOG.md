# Changelog

All notable changes to the Supply Chain Atlas site are recorded here, in the form described by [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The site, the bundle contract and each item's study are versioned separately. [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md#versioning) says how each is versioned and when a release is made. An item's own changes are in its `research/<id>/CHANGELOG.md`.

## [Unreleased]

### Summary of the catalog

The Supply Chain Atlas is a catalog of object studies. Each study traces where the parts of one everyday object come from, with the evidence for every line. The front page lists the studies in catalog-number order, with their counts, their dates and the method. Each study has its own page at `items/<id>/`, with its own title, description, canonical link, structured data and, when the build renders them, a social preview image. The site is static and has no server. Nothing in the app names a product: everything about an object comes from its bundle in `data/products/`. The first study is Field note 001, a road bicycle, and its counts are on the catalog page.

### Added

- Catalog routes. The front page is the catalog at the site root, and each study is a pre-generated page at `items/<id>/`, with its own head for search engines and link previews. The build writes `404.html`, `sitemap.xml` and `robots.txt`, and serves a web app manifest. An old `?product=<id>` address moves to the study's own address.
- Share images. With `SCV_SHARE_IMAGES=1`, the build renders a 1200 by 630 image for the catalog and for each study, in Chromium. The deploy workflow sets it.
- Bundle contract 2.2. A shared registry of makers and places (`data/registry/`) gives one record to each maker and place that more than one study names, so each record has one label, one country and one place. `registry-index.json` lists the studies that name each record. Displayed text is plain, the two claims of a conflict share a subject, and a summary ends with a full stop. Schema 2.0 and 2.1 bundles are still accepted.
- Bundle contract 2.1. Each study has a catalog number, a category, a one-sentence summary, a revision time, optional journey titles and up to three editorial lead claims per node. The catalog fields are written in `research/<id>/meta.json`. Schema 2.0 bundles are still accepted.
- `make new-product` and `scripts/new_product.py` scaffold `research/<id>/` for a new study. A scaffold never overwrites an existing folder and never writes a bundle.
- A generated `apps/web/public/products/catalog.json`, with each study's index fields, its derived counts, its hero part labels and its illustration path.
- A second, fictional test fixture, `test-kettle`, of a different kind from the first. The integrity gate checks both fixtures.
- The globe is drawn on a canvas, as an orthographic projection with d3-geo, with zoom. Its 50m country atlas is a separate chunk that loads when a view zooms in.
- Lighthouse CI in the gate (`make lighthouse`, the `lighthouse` job). It audits the catalog and the first two items of the built catalog, with the Chromium that Playwright installs. Its accessibility, best-practice, SEO and byte-weight assertions are errors. Performance and the largest contentful paint are warnings in the report.
- A weekly `revalidate` workflow and `make revalidate`. The gate's errors fail the run. Its warnings fail the run only when they are not acknowledged, or when an acknowledgement is past its review date. The same applies to source links. Acknowledgements are in each study's `research/<id>/verification.json`, and `scripts/check_acknowledged.py` makes the comparison.
- The acknowledged warnings for the first study: its five unverified captures, each with a reason and a review date of 2027-01-08. Its three unreachable source addresses are acknowledged the same way.
- A study changelog, `research/xlab-rs7/CHANGELOG.md`, written from the history of the study. `make data-check` checks that a revised study has an entry for its `revised_at` day.
- The illustration standard, [docs/ILLUSTRATIONS.md](docs/ILLUSTRATIONS.md), with a generic checker (`scripts/illustrations/check_illustration.py`) and its geometry module, a three-part template, and tests. `make illustration-check ID=<id>` checks one item, and `make data-check` checks every item.
- `make clean-clone-check`. It runs the CI steps on HEAD plus the working tree's changes, in a temporary copy. A change that depends on a file that is not committed is found before a push, and the untracked files it used are listed.
- The deploy smoke test requests a directory address for an item, and an unknown item, which must answer 404. It runs `apps/web/scripts/check-dist.js` when the checkout has it.
- Decision records ADR-17 to ADR-19 in [docs/DECISIONS.md](docs/DECISIONS.md): required and advisory checks, acknowledged warnings, and the illustration checker.
- Release hygiene: this changelog, a versioning scheme and a release checklist in `docs/CONTRIBUTING.md`, issue forms for a correction to a study and for a proposed item, a catalog section in the pull request template, and code owners for the new folders.
- `docs/CATALOG.md`, the editorial standard for an item: what an item is, what each mark may and may not claim, house style, lead claims and the summary, the illustration standard and the quality bar.
- `scripts/check_docs.py` checks the environment variables and the `npm run` scripts that the documents name, as well as their paths and make targets. It also knows the generated and optional outputs that a fresh checkout does not have, which are listed in `GENERATED_OUTPUTS` with the reason for each.

### Changed

- A study's summary is checked against its bundle. `meta.json` may name a traced part and the count of its candidate sites in `summary_facts`, and the merge refuses the study when the summary states another count, or when the bundle's count differs (N8, documented in `docs/CATALOG.md`).
- A brand named on a part's listing, with no source that names its maker, is said as a brand: "Branta is named on the listing. No source says who makes this part." The parts table's Maker column reads "Branta (brand named on the listing)" in that case, not "not named in any source".
- A maker's company address does not turn a "who makes it" step into a globe. The step shows its plate, which names the maker and says no source gives a place for it. A company address is drawn as a square only while its maker is part of the step on screen; a place a source gives as company context is a quiet dot.
- The globe no longer uses WebGL. It was a three.js scene built with react-globe.gl, and it is now a canvas drawing with d3-geo. Where a canvas is not available, or while the globe loads, the places are listed as text in its place.
- Bundle size budgets are set in the Makefile, and `make size` prints the sizes it measures. The budgets are not repeated in the documents.
- The `visual` job runs only on manual dispatch and is not required, until its Linux baselines are committed. A dispatch without them fails with a message that says what to do.
- The weekly revalidation no longer runs the gate with `--strict`. A warning that is already acknowledged does not fail it, and a new one does.
- The site's frame and the catalog page live in their own folders, `shell/` and `catalog/`, and the lint rules keep them apart from the item page in `app/`.
- The integrity gate reads schema 2.0, 2.1 and 2.2 bundles, and the merge writes 2.2.
- The item page's first download is under its 115 KiB target, against the 122 KiB budget, which is unchanged. The sections below the stage, the chain diagram, the evidence drawer, the recording view and the bundle's integrity checks load on demand.
- The copy of the item page follows one set of words: the play control reads "Play" or "Pause", the step controls are "Previous step" and "Next step", an evidence control reads "View evidence" and names what it opens, the disclosure reads "Show all N open questions" or "Show fewer", and every date reads "Oct 10, 2026".

### Fixed

- A source label in the record's basis line is cut at a clause, never mid-phrase, and a line that counts further sources never ends in an ellipsis before "+N more" (for example "Cited: Shimano Inc. annual securities report, +2 more").
- `make lint-docs` and `make test-py` passed only in a working tree that held the build output. The checker now accepts a declared generated output, and a path that git ignores, including a directory that does not exist yet. It checks a trailing-slash directory name as a path.
- The skip links are the first focus stop of an item page, including before the app has loaded, and the hidden skip link no longer covers the top bar's wordmark.
- The legacy `?product=` script is named by the base path, so the address moves under a sub-path build too.
- On a tablet, the journey controls sit under the first figure, so Next changes what a reader sees without a scroll.
- Every evidence control's accessible name begins with its visible text, as Lighthouse requires.
- The deploy smoke test checked the not-found page as a file. It now checks the status that an unknown item returns.
- Documents named measured sizes and checks that had gone stale. They now point to `make size` and to the Makefile.

### Removed

- The three.js and react-globe.gl scene, its WebGL probe and its static fallback.

### Security

- Every external request is a link that a reader chooses to follow. The page makes no third-party request. Source links are shown only for http and https addresses, and they open with `rel="noreferrer noopener"`.
- The JSON-LD block on each study page is escaped so that no string can end its script element early.
