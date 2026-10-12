# Web app architecture

The web app in `apps/web` is a static Vite, React 18 and TypeScript (strict) site. It has no server, no API and no state outside the browser. Its pages are real files that the build writes: a catalog front page, one page per item, a not-found page, a sitemap and robots.txt. The browser loads the catalog and one item's bundle at run time, validates them with zod, and draws them. The bundle contract is in [CONTRACT.md](CONTRACT.md), the editorial standard for an item is in [CATALOG.md](CATALOG.md), and the decisions behind this design are in [DECISIONS.md](DECISIONS.md). Paths in this document are from the repository root.

## Routes and pre-generation

GitHub Pages serves files, not routes, so every address the site uses is a file the build writes or a path the app reads from the URL.

| Address | Written by | What it is |
| --- | --- | --- |
| `/` | `apps/web/scripts/postbuild.js` rewrites `index.html` | The catalog front page. Its head has the site's own title, description, canonical link, Open Graph and Twitter tags. |
| `/items/<id>/` | `postbuild.js`, one file per catalog entry | The item's page. Its head has that item's title, description, canonical link, `og:image` and Twitter tags, and a schema.org `Dataset` JSON-LD block. The app renders the study into it. |
| `/items/<id>/#step=<step id>` | the app, in the hash | A journey step. `#method` opens the method section. |
| `/?product=<id>` | the app | The old address of an item. It moves to `/items/<id>/`, keeping the query and the hash. |
| `/404.html` | `postbuild.js` | Served by the host for unknown paths. It is marked `noindex`. |
| `/sitemap.xml`, `/robots.txt` | `postbuild.js` | The catalog and every item. robots.txt names the sitemap. |
| `/manifest.webmanifest`, `/favicon.svg` | `apps/web/public/` | The web app manifest and the icon. |
| `/products/index.json`, `/products/catalog.json`, `/products/registry-index.json` | `scripts/sync_products.py` | The product list, the catalog entries with their derived counts, and the studies that name each registry record. |
| `/products/<id>/bundle.json`, `/products/<id>/illustration.svg` | `scripts/sync_products.py` | One item's data and drawing, copied from `data/products/`. |
| `/share/catalog.png`, `/share/<id>.png` | `apps/web/scripts/render-share-images.js`, only with `SCV_SHARE_IMAGES=1` | The 1200 by 630 share images. |
| `?record=1` | the app | The recording preview (see below). `aspect=16x9` (the default) or `4x5` picks the frame; `t=<ms>` opens paused at that time. `capture=1` hides preview controls and transcript for automated frame capture. `loop=0` stops on the closing card. The view reports its timeline's end in `data-end` and each beat's start in `data-beat-start`. |

`postbuild.js` runs after `vite build` and reads only what the build made. It takes its base path from `SCV_BASE` and its origin from `SCV_SITE_ORIGIN`. Every canonical link, `og:url`, `og:image` and sitemap entry is `origin + base + path`, so the origin carries no path. When `SCV_SITE_ORIGIN` is unset it writes `http://localhost:4173` and prints a warning, so a local build is never mistaken for a deployed one. The page-head builders in `site-pages.js` are pure functions, and `postbuild.js` only reads and writes files around them. `pageSet` builds every file in memory, so a failure writes nothing, and `postbuild.js` only writes them. `apps/web/src/test/site-pages.node.test.ts` and `share-images.node.test.ts` check the builders: escaped titles and summaries, JSON-LD that parses and cannot end its script element early, canonical links under a sub-path, the sitemap, the not-found page and the skeleton.

**The pre-rendered skeleton.** `withPage` removes the head tags of the template, puts the page's own in before `</head>`, and writes a static skeleton into `#root`: for an item, the top bar, title and build subtitle, Contents, opening finding, reserved figures and opening navigation; for the front page, the top bar, masthead and entries with their summaries. Both are built from the catalog entry, so the title and finding are available before the script runs. Skeleton styles use the scv-pre class prefix and match the app's geometry to avoid layout shift. Before generating pages, `postbuild.js` uses `apps/web/scripts/inline-stylesheets.js` to inline Vite's initial stylesheets in order, avoiding separate render-blocking CSS requests. Asset URLs retain their built base path; lazy stylesheets remain separate. The helper rejects paths outside the build output, and `apps/web/src/shell/inlineStylesheets.node.test.ts` verifies root and subpath builds, missing files and safe style-element content.

Generated catalog and item pages preload the catalog JSON. An item page also preloads its own bundle, so its transfer can start before the catalog resolves. The app reuses the response and still validates catalog membership, bundle shape and integrity before rendering. No other studies are prefetched. The browser regression in `apps/web/e2e/smoke.spec.ts` delays the catalog, verifies the early bundle request, and checks that the app makes only one request for it.

The app mounts into `#root > #app`, which is transparent to layout (`display: contents`), so the skeleton is not replaced by a render. While the catalog or the study is loading, the app draws nothing into `#app`. When its content is ready, a layout effect removes the skeleton in the same commit, so the reader sees one change, not a flash. A page without a skeleton (the dev server, the not-found page) shows the loading panel as before.

Each item page is a real file, so a link shared on LinkedIn or read by a search engine carries that item's title, description and image without running the app. The app then repeats the same values in the document head when a reader moves inside the site (`apps/web/src/shell/pageHead.ts`).

## Layers and import rules

Code is in layers under `apps/web/src/`. An arrow means "may import from". The rules are enforced by lint: `apps/web/eslint.config.js` sets `no-restricted-imports` patterns for each folder, and `npm run lint` fails on a breach.

<!-- docs-check: ignore -->
```text
main.tsx, App.tsx          entry: loads the catalog and one bundle, routes, mounts the page
  -> catalog/              the front page: the list of items and the method
  -> shell/                the frame of every page: header, footer, skip link, not-found, status, errors
  -> app/                  the item page: composes the features, owns section/step/finding links and recording mode
     catalog/, shell/, app/ -> features/ only through a feature's index.ts
     catalog/, shell/, app/, features/ -> data/       pure selectors over a bundle
     catalog/, shell/, app/, features/ -> contract/   bundle types, schema, loader
     data/ -> contract/
```

| Folder | What it holds | May import |
| --- | --- | --- |
| `apps/web/src/contract/` | Bundle and catalog types, the zod schema (`schema.ts`), the validator (`validate.ts`), and the loader that fetches and checks the catalog and a bundle (`load.ts`) | nothing in the app |
| `apps/web/src/data/` | Pure functions over a `Bundle`: supply chains and tiers, claims, conflicts, gaps, places, processes, distances, the labels and the legend, formatting | `apps/web/src/contract/` |
| `apps/web/src/features/<name>/` | One user-facing unit each: `illustration` (the exploded drawing), `globe` (the map), `journey` (the sequence and its state), `evidence` (claim cards, the drawer, the ledger, the gaps), `chain` (the chain diagram of a part's materials and steps). Its public API is its `index.ts` | `apps/web/src/contract/`, `apps/web/src/data/`, `apps/web/src/hooks/` |
| `apps/web/src/catalog/` | The front page: the masthead, how to read an entry, the controls (a category filter from two categories, a search box and a sort order from six studies), the ruled list of entries, and the method. Each entry's illustration is inlined from `products/` | `apps/web/src/contract/`, `apps/web/src/data/`, `apps/web/src/features/*/index.ts`, `apps/web/src/shell/` |
| `apps/web/src/shell/` | The error boundary, the frame of every page (`SiteFrame`), the not-found and status panels, the route parser, the head, the section scroll, and the load-error messages | `apps/web/src/contract/`, `apps/web/src/data/`, and the `index.ts` of a feature |
| `apps/web/src/app/` | The item page: the stage, the chapters and the method, the connectors that join the illustration to the globe, the hash and record-mode hooks | `apps/web/src/contract/`, `apps/web/src/data/`, `apps/web/src/features/`, `apps/web/src/hooks/`, `apps/web/src/shell/` |
| `apps/web/src/hooks/` | Small shared hooks, such as the reduced-motion preference | nothing in the app |
| `apps/web/src/styles/` | Design tokens, the fonts and the global stylesheet | nothing |

The lint rules, as written in `eslint.config.js`:

- A feature may not import another feature, or anything in `apps/web/src/app/`, `apps/web/src/catalog/` or `apps/web/src/shell/`. Shared logic belongs in `apps/web/src/data/`, and data goes into a feature through its props.
- `apps/web/src/data/` and `apps/web/src/contract/` may not import from `apps/web/src/features/`, `apps/web/src/app/`, `apps/web/src/catalog/` or `apps/web/src/shell/`.
- `apps/web/src/catalog/` and `apps/web/src/shell/` are peers of `apps/web/src/app/`. They may not import `apps/web/src/app/`, and they import a feature only through its `index.ts`, never a file inside it.

Two rules that lint does not enforce are tested. `apps/web/src/test/naming.node.test.ts` fails when any non-test source names the product, its parts or its makers, so the app stays product-agnostic. The fixture-sync test keeps the TypeScript test fixtures equal to their JSON copies, which the Python gate also checks.

## Loading and the entry

1. `main.tsx` imports the self-hosted fonts and the global styles, then renders `App` inside an error boundary.
2. `App` loads `/products/catalog.json` once, because every page needs it. The front page lists it, and an item is checked against it.
3. `resolveRoute` (`apps/web/src/shell/route.ts`) reads the path below the base path. The catalog is the root. `items/<id>/` is an item, and an id that fails the id pattern is not found. A `?product=<id>` address is a legacy item, and `App` replaces it with the item's address.
4. For an item, `App` loads `products/<id>/bundle.json`, parses it with the zod schema in `apps/web/src/contract/`, and renders `apps/web/src/app/ProductPage.tsx`. A load failure shows one of four plain messages (network, not found, invalid, server). The technical detail goes to the console, never to the page. A result for an earlier id is dropped, so the page never shows another study's content.
5. The same origin serves every request, which `connect-src 'self'` requires.
6. While the catalog or the study is loading on a page the build wrote, the skeleton stays on screen and the app renders nothing. Once the content is ready, the skeleton is removed in the same commit (`App.tsx`).

## The item page

`apps/web/src/app/ProductPage.tsx` composes the study. It is keyed by the bundle's id, so a new study starts from a clean state. The journey is the spine of the page. Its states and its controls are described below, and the features it draws are in the sections after.

**Journey.** `apps/web/src/features/journey/buildJourney.ts` turns a bundle into stable, ordered findings: orientation frames, then each hero part's maker-and-factory and materials questions when present, then the overview. `readerNavigation.ts` presents the part questions as the primary reading route, with deliberate part selection and Previous/Next links between findings. The overview remains an explicit destination. Stable step IDs continue to support `#step=<id>` links. Findings use bundle-backed statements and editor-selected lead claims; they do not advance on a timer.

`reducer.ts` is pure and has only `next`, `prev` and `goto` actions. Its index stays within the available journey. Record playback has its own timeline and clock in `apps/web/src/app/record/`; it does not drive the study reader.

**Controls and keyboard.** `JourneyControls` is a compact, reader-led navigator: a part picker, that part's Maker & factory and Materials questions, Previous/Next finding buttons, and a quiet Build overview action. The control names include their destinations. There is no Play/Pause control in the study. ArrowLeft and ArrowRight move between findings from within the stage, except while focus is on an illustration part; Space and Enter retain native button activation. `apps/web/src/features/illustration/roving.ts` moves focus between the illustration's parts with arrow keys and stops at the ends rather than wrapping.

**Links in the URL.** `apps/web/src/app/useStepHash.ts` keeps the current step's id in the hash as `#step=<id>`. Section navigation uses `#method` and the other section ids. `?part=<id>&claim=<id>` opens a shared finding link in the relevant part and evidence drawer; `?claim=<id>` opens a global finding without inheriting a selected part. Unknown identifiers are ignored.

**Caption and evidence.** `JourneyCaption` anchors the current finding with its question, part and answer-first copy. The stage's View evidence action opens claims selected for that finding; a separate, quieter “All evidence for this part” control in the drawer broadens the view when needed. The drawer keeps the claim, exact source quote and scope together, with capture details and surrounding text in Research details. It traps focus, closes on Escape, makes the background inert and restores focus to its opener. Finding changes occur only through reader actions or a shared link.

**Record mode.** `?record=1` opens a recording preview (`apps/web/src/app/record/`), a composition with one `main` and no page chrome. Its toolbar supports play/pause, scrubbing, aspect selection and return to the study; a transcript lists the beats and their captions. `t=<ms>` starts paused at that point, while playback remains available. Only the explicit `capture=1` parameter hides the preview controls and transcript for automated capture. The timeline runs from title through the selected hero-part journey to a closing card, then loops; `loop=0` holds on the closing card. Beat durations are based on caption length (3.5–9 seconds); the closing card holds for 1.2 seconds before the loop. Each caption's compact source credit is derived from the claims used for that finding, with source names and retrieval years; material captions include relevant material and process claims. Site captions identify their source. The timeline and globe camera are pure functions of time, so a frozen frame is deterministic. Record-mode figures are inert. Both 16:9 and 4:5 layouts preserve a coherent selected-part illustration crop. Recording map labels expand merged marks to show every site name; study maps do not show distance labels or inferred possible paths by default. `make recording ASPECT=16x9` (or `4x5`) builds the site, serves it and writes each timeline frame as a numbered PNG under `recording/<aspect>/`; `apps/web/scripts/capture-recording.js` documents capture flags and prints the `ffmpeg` command. Chromium is required (`make browsers`).

**Stage, the second figure.** The stage is the first screen. It has the exploded illustration, the globe or its substitute, the reader controls and the finding. The second figure is adaptive. Its plate shows what the current finding calls for, with one header and caption style:

- **The globe**, when the step has relevant located places. The intro draws a whole sphere in a square plate. A traced part and the overview draw a map fill, edge to edge, with the locator inset showing where the view is. Candidate sites are limited to the selected part or hero parts in overview.
- **A chain diagram**, for a materials finding. The reader view puts directly build- or owner-unit-linked materials and process records first. Broader manufacturing inputs remain in the deliberate General manufacturing context disclosure, rendered with their original provenance; the recording's full diagram remains unchanged. If no direct material or process is recorded, the reader view says so instead of drawing the part alone as though it were a material specification.
- **An unknown finding**, when no relevant globe or materials diagram can be drawn. The finding itself states what is unconfirmed, while the single figure remains the object locator. A company address is not a factory for a part and does not turn a maker question into a globe.


**Beneath the stage** the page holds the supporting study sections. The compact Contents disclosure links to Part details, Build differences, Parts, Sources and Research method and data. Parts remain a searchable index; the dossier gives a selected part's facts and questions. Build differences, Sources and Method use quiet disclosures so the main reading flow stays focused. The build comparison separates current published values from other-unit and company-context claims and keeps each value linked to its source evidence. Sources group the cited documents by role and link back to their statements. These sections retain their provenance and read the bundle through selectors and props.

## The globe

The globe is a two-dimensional canvas drawing of the sphere in an orthographic projection, made with d3-geo. It has no WebGL and no three.js. A plain canvas draws the sphere, its graticule, its country fills and borders, its lines and its marks, so it runs on any browser with a 2D context.

- **Loading.** `apps/web/src/features/globe/GlobeView.tsx` is a forward ref whose `GlobeHandle.project(lat, lon)` returns screen pixels relative to the plate, or null. Its canvas renderer, `GlobeCanvas`, is a lazy chunk fetched once the browser is idle after the first paint, and at the latest after 1.2 seconds. Until then, and in a browser without a 2D canvas, the list of places stands in for the globe, as text and as buttons a keyboard can use. The list stays beside the globe for screen readers.
- **Countries.** The 110m country atlas (`atlas.ts`) is in the globe chunk and draws the whole sphere. The 50m atlas is a second lazy chunk, loaded the first time a view zooms past 2.5. It is for the close views, where the coast of the 110m atlas shows facets. It is large, so the globe pays for it only when it is zoomed in. The recording never loads it, so every frame is drawn from the same countries.
- **Projection and camera.** `projection.ts` writes out the orthographic formula that d3-geo uses, so labels, marks and the hit test read the same positions the paths are drawn at. `camera.ts` animates the view between focuses: longitude turns the short way round, zoom grows on a ratio, and an interrupted move turns on from where the camera is. A move takes 700 ms, and reduced motion moves at once. Without a focus the globe turns slowly, at two degrees a second, and only while the journey is playing and motion is allowed.
- **Zoom.** `framing.ts` holds the two fits and nothing between them. `sphere` draws the whole disc at zoom 1, centred on the focus, in a square plate. `fill` draws the sphere at a zoom at which every corner of the plate lies inside the limb, or a higher zoom where a cluster needs one, so no limb shows. `viewForFocus` resolves a focus to a view for the plate's size, so the fill zoom follows the plate. A cluster's own zoom is capped at 3.5, and the centre stays within 60 degrees of the equator. Under a fill the sphere may extend beyond the plate, and the plate clips it.
- **Places.** `clusters.ts` groups places that overlap at the current zoom. `labels.ts` picks labels by precision and activity and keeps them clear of every mark. In recordings, merged marks list all member names in a deterministic screen order; the study view does not show distances or inferred possible paths by default. `overlay.ts` writes labels as DOM text over the canvas, not canvas text. `hit.ts` finds the mark under a pointer. The study stage narrows candidate sites to the selected part's supply chain or, in overview, the hero parts.
- **Lines.** Three kinds of line are drawn, and each is explained in words in the legend:
  - a **cited** line, solid orange, 2 pixels wide, where a source ties two places together for this product or these companies;
  - a **probable** line, dashed ink, where the link is typical for the industry and not confirmed for the object;
  - an optional **possible path**, a faint dotted hairline derived from located upstream places to the place of purchase. It is not stored, makes no claim about this product's route and is disabled by default.

  A company site is a hollow ring, not a line. The purchase place is a diamond. When a path leaves the plate, `exit.ts` names the place that the reader can follow out of view.
- **Flow.** A cited line carries one travelling highlight, with a period of 3.6 seconds. It is off under reduced motion and when the journey is paused.
- **Pixels and idle work.** The canvas uses at most two device pixels per CSS pixel. `apps/web/src/app/useActivity.ts` follows the stage with an `IntersectionObserver` and the page visibility, and it stops the frames while the stage is away.

The globe's data comes from `buildGlobeData(bundle, {activeNodeIds, activePlaceIds, activeRouteIds})`. Its arcs are the bundle's routes and place-bearing edges at the tier their claims give. The stage filters the data to the step's relevant places and candidate sites. Context relationships do not become supply links.

## The exploded illustration

`apps/web/src/features/illustration/ExplodedIllustration.tsx` is a forward ref. Its `IllustrationHandle.partRect(nodeId)` returns the on-screen box of a node's part or parts, which the connectors use. The SVG is fetched from the same origin, passed through `sanitizeSvg.ts`, and mounted with its ids prefixed, so the drawing's ids never meet the page's own. `placements.ts` and `layout.ts` place the parts, `motion.ts` computes the explode offsets for a given progress, and `useExplodeClock.ts` drives the animation. Reduced motion shows the exploded state at once.

`sanitizeSvg.ts` is the one place where a file from outside the app becomes markup. It parses the SVG, removes the elements that can run code, pull in another document, animate an attribute or name the figure (`script`, `foreignObject`, `style`, `iframe`, `object`, `embed`, `link`, `meta`, the animation elements, `title` and `desc`), drops any `href` or `url()` that points outside the file, and removes `xml:base`. The page names the figure from the bundle, so the drawing's own text never becomes its accessible name.

`apps/web/src/app/useConnectorLayer.ts` draws the leader lines that join the highlighted part on the illustration to the highlighted places on the globe. It reads both handles on each animation frame, and it stops when the stage is not visible. In the recording the leaders bow further, so a line into a tall plate reads as a curve.

## Evidence and the claim card

`apps/web/src/features/evidence` holds what a reader opens to check a line.

- **`EvidenceDrawer`** is a modal dialog. It traps focus, closes on Escape, and makes the rest of the page inert. Opening it pauses the journey. Claim statements and source quotes are immediately visible; capture metadata (status, source locator, check date and full-record fingerprint control) is available in a disclosure.
- **`ClaimCard`** shows tier and scope in words. A source link appears only when its URL is http or https (`safeHref`), and opens in a new tab with `rel="noreferrer noopener"`. Shared finding links retain a part selection only for component claims.
- **`TierBadge`** and **`TierLegend`** give each evidence tier its word. Tier describes support; scope separately says whether a claim concerns the published build, this owner's unit, other units, a company generally or industry context. A cited company-context claim is still not confirmation about this unit, and a probable industry claim is not product-specific.
- **`Ledger`**, **`GapsPanel`**, **`ProcessStrip`** and **`ConflictsPanel`** are the parts the page and the drawer show. Each takes the bundle and the node it is about as props.

## Catalog data and the share images

`scripts/sync_products.py` runs as `predev` and `prebuild`. It copies `apps/web/src/data/products/**` into `apps/web/public/products/`, which is generated and never committed, and it writes `catalog.json` beside the copy. Each catalog entry holds the index fields, the schema version, the derived counts (`parts`, `sources`, `cited`, `probable`, `open_questions`, `places`, `object_cited`, `object_probable`, `context_cited`, `context_probable`), the hero part labels, the illustration path and view box, and the maker registry ids. The entries are sorted by catalog number, then by id. The app and `postbuild.js` both read this file, so the front page and the item pages list the same entries.

With `SCV_SHARE_IMAGES=1`, `postbuild.js` calls `render-share-images.js`. It renders one 1200 by 630 image for the catalog and one for each item, in the Chromium that the build installs (`make browsers`). The image is drawn from a small template that uses the self-hosted fonts, which are served to the page by a route rather than fetched from the network. The item's illustration is put through the app's own `sanitizeSvg.ts`, so the image holds only what the page would show. The item's page names its image only when the file exists, so a build without share images still works.

## Shared registry

`data/registry/` holds the makers (`makers.json`, ids `mk-`) and the places (`places.json`, ids `pl-`) that more than one study may name. Each record has one label, one country and, for a place, one pair of coordinates and one precision, so every study shows the same values for the same maker or place. `scripts/merge_findings.py` fills each study's label, country and coordinates from its record. The integrity gate checks the records, and each bundle's references to them, in `packages/validator/src/scv_validator/registry.py`. `scripts/check_products.py` runs the same checks across the catalogue. The decision is ADR-20 in [DECISIONS.md](DECISIONS.md).

`scripts/sync_products.py` writes `apps/web/public/products/registry-index.json` beside the bundles. For each maker and place it lists the sorted ids of the studies that name it, and a record that no study names has an empty list. Each catalog entry lists its makers' registry ids (`maker_registry_ids`). The app loads the index (`loadRegistryIndex` in `apps/web/src/contract/load.ts`), and `studiesForMaker` in `apps/web/src/data/registry.ts` reads it. No page shows those counts yet. A study never depends on the registry at run time: the page reads the bundle only.

## Performance budgets

`make size` checks the gzipped JavaScript after a build against two budgets, `ENTRY_BUDGET_KB` (the entry script and its preloads) and `TOTAL_BUDGET_KB` (all JavaScript). Both are set in the Makefile, the only place they are set, and `make size` prints the sizes it measures. The numbers are not repeated here, because they change with each feature. The total counts every lazy chunk, because a reader who opens a section, the chain, the drawer, the record or zooms the globe downloads it. `apps/web/vite.config.ts` sets `chunkSizeWarningLimit` above the 50m atlas, so the build is quiet about the one chunk that is meant to be large.

Lighthouse CI measures the page itself, on a simulated mobile device, for the home page and the first two items of the catalog. [CONTRIBUTING.md](CONTRIBUTING.md#lighthouse) lists the assertions and their levels. Accessibility, best practices, SEO and the total byte weight are errors, because they do not depend on the runner's speed. Performance and the largest contentful paint are warnings in the report. The first text of each page is in the built HTML (the skeleton, see Routes above), so the first screen does not wait for the script.

### Performance notes

These notes say what the first download contains, by category, and which parts are loaded later. The first download is the entry script and the chunks it preloads, which is what `make size` measures. Rollup decides how the code is split and names the files, so the notes name categories, not files. To re-measure, run `npx vite build --mode production --sourcemap` into a scratch directory, then sum each source module's share of the minified output through the source map.

- **React and React DOM** are the largest share of the first download, and the first screen needs them.
- **zod** is the second largest. Its schema engine checks a bundle's shape before anything is drawn. Its JSON Schema export (the to-JSON-Schema module and the JSON Schema processors) is also in the first download: zod's classic API attaches a `toJSONSchema` method to every schema, so the export cannot be removed while the classic API is in use. zod's mini build has no such method and would drop the export. That is a change to the contract code, not to the app's features, and it has not been made.
- **The bundle's integrity checks** (`apps/web/src/contract/validate.ts`) are a lazy chunk. The loader downloads them alongside the bundle, then checks the bundle's shape, requested id and integrity before returning it. Nothing is drawn from an unchecked study, and the checker does not add a serial request after the data arrives.
- **The sections below the stage** (the dossier, the parts table, the disagreements matrix, the bibliography and the method) and the **recording view** are lazy chunks, read after the journey.
- **The chain diagram** is a lazy chunk, loaded when the first chain beat is shown (`apps/web/src/features/chain/index.ts`).
- **The evidence drawer** is a lazy chunk, loaded on the first open (`apps/web/src/features/evidence/index.ts`). Its claim card is in that chunk too.
- **The front-page catalog** is in the first download of every item page, because the app imports the catalog page eagerly. A lazy catalog would have to keep the skeleton on screen until its chunk loads, which is not done.
- **The page-head functions** in `apps/web/scripts/site-pages.js` (`headEntries`, `publishedItems`, `itemJsonLd`) are imported by the app, so their code is in the first download. They are shared with the build script, so there is one implementation.
- **Not candidates.** The illustration, the journey state and its controls, the stage and the globe's data are on the first screen.

## Accessibility

- One `h1` per page, and a skip link as the first focus stop. The journey controls are reached by the skip link on an item. The pre-rendered page carries the same skip links, so the first Tab stop is a skip link before the app has loaded.
- Every control is keyboard reachable with a visible focus ring. The illustration is one tab stop, with arrow-key movement between its parts.
- A probable item is labelled in words, never by colour or dash alone. Each mark in the legend has its meaning in words.
- `apps/web/e2e/accessibility.spec.ts` runs `@axe-core/playwright` on the initial state, a mid-journey step and the open drawer, with the WCAG 2 A and AA rules, and fails on any violation. The Lighthouse accessibility score must be 1 in CI, and it is an error-level assertion.

## Security and the page

The page's own rules are in [SECURITY.md](SECURITY.md). In brief: `apps/web/index.html` sets a Content Security Policy meta tag with `default-src 'self'`, `script-src 'self'`, `connect-src 'self'`, `object-src 'none'`, `base-uri 'self'` and `form-action 'none'`. Bundle strings are rendered as text, and the only markup that reaches the page is the illustration, after the sanitiser. The fonts are self-hosted from `apps/web/src/styles/fonts.css`, which imports the `@fontsource` packages, so no font request leaves the origin.

## Design tokens

`apps/web/src/styles/tokens.css` holds the colours, the type families, the label size and tracking, the spacing and the rule. Components take their colours from the tokens, never as literals. `tokens.node.test.ts` checks the contrast ratios that the comments in that file state.

## Test strategy

| Level | Tool | Where | What it covers |
| --- | --- | --- | --- |
| Unit | Vitest | next to the code, `apps/web/src/**/*.test.ts`, and `*.node.test.ts` for the Node-side checks | `apps/web/src/contract/`, `apps/web/src/data/`, the pure logic of `journey`, `globe` and `illustration`, and the scripts' pure builders |
| Component | Vitest, Testing Library, jsdom | next to each component, `*.test.tsx` | one feature's behaviour with its props, including keyboard and focus |
| Integration | Vitest | `apps/web/src/App.test.tsx`, `apps/web/src/app/*.test.{ts,tsx}`, `apps/web/src/catalog/*.test.tsx`, `apps/web/src/test/` | the catalog, the item page with a fixture, the step and record logic, the fixtures against the schema |
| End to end | Playwright | `apps/web/e2e/` against `vite preview` on the built `dist` | the pages load without an alert or a console error, the journey, the drawer, the layout budgets, record mode, axe, and the focus and role rules. The sub-path project builds its own copy under a base path, and the catalog spec runs there too |
| Data gate | pytest and the Python gate | `packages/validator` | every bundle and both web test fixtures, against the rules in CONTRACT.md |
| Repository scripts | pytest | `packages/validator/tests/` | the Python scripts in `scripts/`, loaded by path, including `check_docs.py`. The Node build scripts' pure builders (`apps/web/scripts/site-pages.js`, `render-share-images.js`) are unit-tested in `apps/web/src/test/*.node.test.ts`, and the browser part of the share images is checked by the deploy smoke test, which needs the images to answer |
| Visual | Playwright `toHaveScreenshot` | `apps/web/e2e/visual.spec.ts`, baselines in `apps/web/e2e/visual.spec.ts-snapshots/` | the catalog (desktop and phone), an item at its intro, the stage at a part, a globe, chain and unknown step, the dossier, the disagreements, the parts, the sources, the method, the evidence drawer and the not-found page. It runs only with `make visual` (or `npm run visual`), in the pinned Playwright image, with reduced motion and a `maxDiffPixelRatio` of 0.002. The Linux baselines are not committed yet, so the `visual` job runs on manual dispatch only. The policy is in [CONTRIBUTING.md](CONTRIBUTING.md#visual-regression) |
| Pre-rendered text | Playwright (`smoke.spec.ts`) | `apps/web/e2e/smoke.spec.ts` | the raw HTML of the front page and of an item holds the title and the summary, and the first screen does not move on load (layout shift below 0.02) at 1440 by 900 and at 390 by 844 |
| Determinism | `make data-check` | `scripts/` | the committed bundle, index and illustration match what the scripts build; every item's illustration passes the standard in [ILLUSTRATIONS.md](ILLUSTRATIONS.md) and its findings match its drawing; each revised study has a changelog entry |
| Documents | `make lint-docs` | `scripts/check_docs.py` | every path, link, make target, `SCV_`/`E2E_` variable and `npm run` script in the README and `docs/` exists, or is ignored by git, or is a declared generated output (`GENERATED_OUTPUTS`) |
| Pages build | the deploy smoke test | `.github/workflows/deploy.yml` | the build under the Pages base path, with the item page, sitemap, robots, 404 page and share images answering, and the canonical link and `og:image` naming the Pages origin |
| Performance | Lighthouse CI | `apps/web/lighthouserc.json`, the `lighthouse` job | the catalog and the first item, against the budgets above |
| Scheduled | `revalidate.yml` | weekly | `make revalidate`: the gate's errors fail, and its warnings fail unless acknowledged; a link check, where a broken link fails unless acknowledged; a changelog check. See [CONTRIBUTING.md](CONTRIBUTING.md#revalidation) |

Coverage thresholds, from `apps/web/vite.config.ts`, are global: 85% lines, 90% functions, 85% statements and 80% branches. The contract and the data layer must each reach 95% of lines. `make test-web` prints the figures the suite reaches.

The web test fixtures are in `apps/web/src/test/fixtures/`. They are two small, fully fictional bundles, `testBikeBundle` and `testKettleBundle`, of two different kinds of object, so no rule that holds for one item only goes unnoticed. The gate checks both (`make validate-data`). Tests use the fixtures, not the product's data, so a change to the product does not move a unit test.

The intentional-throw tests silence exactly the expected error and assert that it was raised. Any other error still reaches the console.

## Build

`predev` and `prebuild` run `scripts/sync_products.py`. `npm run build` runs `tsc --noEmit`, then `vite build`, then `postbuild.js`. The base path comes from `SCV_BASE`, which the Pages workflow sets for a project site, and the origin from `SCV_SITE_ORIGIN`, which the same workflow sets from `configure-pages`. The output is the static `apps/web/dist` folder, which the deploy workflow uploads to GitHub Pages. The build is a function of the committed data and these two variables, so a local build with the same variables is the same site.
