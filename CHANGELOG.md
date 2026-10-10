# Changelog

All notable changes to the Supply Chain Atlas site are recorded here, in the form described by [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The site, the bundle contract and each item's study are versioned separately. [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md#versioning) says how each is versioned and when a release is made.

## [Unreleased]

### Summary of the catalog as it stands, 2026-10-10

The Supply Chain Atlas is a catalog of object studies. Each study traces where the parts of one everyday object come from, with the evidence for every line. The catalog holds one study, Field note 001, a road bicycle (the X-LAB RS7, a published build). Its study has 16 parts, 45 sources, 78 cited claims, 32 probable claims, 23 open questions and 19 places. The front page lists the studies in catalog-number order, with the method. Each study has its own page at `items/<id>/`, with its own title, description, canonical link, structured data and, when the build renders them, a social preview image. The site is static and has no server. Nothing in the app names a product: everything about an object comes from its bundle in `data/products/`.

### Added

- Catalog routes. The front page is the catalog at the site root, and each study is a pre-generated page at `items/<id>/`, with its own head for search engines and link previews. The build writes `404.html`, `sitemap.xml` and `robots.txt`, and serves a web app manifest. An old `?product=<id>` address moves to the study's own address.
- Share images. With `SCV_SHARE_IMAGES=1`, the build renders a 1200 by 630 image for the catalog and for each study, in Chromium. The deploy workflow sets it.
- Bundle contract 2.1. Each study has a catalog number, a category, a one-sentence summary, a revision time, optional journey titles and up to three editorial lead claims per node. The catalog fields are written in `research/<id>/meta.json`. Schema 2.0 bundles are still accepted.
- `make new-product` and `scripts/new_product.py` scaffold `research/<id>/` for a new study. A scaffold never overwrites an existing folder and never writes a bundle.
- A generated `apps/web/public/products/catalog.json`, with each study's index fields, its derived counts, its hero part labels and its illustration path.
- A second, fictional test fixture, `test-kettle`, of a different kind from the first. The integrity gate checks both fixtures.
- The globe is drawn on a canvas, as an orthographic projection with d3-geo, with zoom. Its 50m country atlas is a separate chunk that loads when a view zooms in.
- Lighthouse CI in the gate (`make lighthouse`, the `lighthouse` job). It audits the front page and the first study against the budgets in `apps/web/lighthouserc.json`.
- A weekly `revalidate` workflow. It runs the integrity gate with `--strict` on every bundle and fixture, and it checks every source link, and it fails visibly when either fails.
- The deploy workflow installs Chromium, sets the site origin from GitHub Pages, renders the share images, and checks the catalog, an item page, the sitemap, robots, the 404 page and the share images under the base path.
- Release hygiene: this changelog, a versioning scheme and a release checklist in `docs/CONTRIBUTING.md`, issue forms for a correction to a study and for a proposed item, a catalog section in the pull request template, and code owners for the new folders.
- `docs/CATALOG.md`, the editorial standard for an item: what an item is, what each mark may and may not claim, house style, lead claims and the summary, the illustration standard and the quality bar.
- `scripts/check_docs.py` checks the environment variables and the `npm run` scripts that the documents name, as well as their paths and make targets.

### Changed

- The globe no longer uses WebGL. It was a three.js scene built with react-globe.gl, and it is now a canvas drawing with d3-geo. Where a canvas is not available, or while the globe loads, the places are listed as text in its place. Measured after the change: the entry script and its preloads are 105.74 KiB gzip, and all JavaScript is 386.06 KiB gzip.
- Bundle size budgets are 122 KiB gzip for the entry and 444 KiB gzip for all JavaScript, down from 130 and 900. They are about 15 percent above the measured build.
- The site's frame and the catalog page live in their own folders, `shell/` and `catalog/`, and the lint rules keep them apart from the item page in `app/`.
- The integrity gate reads schema 2.0 and 2.1 bundles, and the merge writes 2.1.

### Removed

- The three.js and react-globe.gl scene, its WebGL probe and its static fallback.

### Security

- Every external request is a link that a reader chooses to follow. The page makes no third-party request. Source links are shown only for http and https addresses, and they open with `rel="noreferrer noopener"`.
- The JSON-LD block on each study page is escaped so that no string can end its script element early.
