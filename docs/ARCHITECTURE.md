# Web app architecture

The web app in `apps/web` is a static Vite, React 18 and TypeScript (strict) site. It reads the product index and one bundle at run time, validates the bundle, and draws it. It has no server, no API and no state outside the browser. The bundle contract is in [CONTRACT.md](CONTRACT.md), and the decisions behind this design are in [DECISIONS.md](DECISIONS.md). Paths in this document are from the repository root.

## Layers and import rules

Code is in five layers, plus the entry files and the styles. An arrow means "may import from". The folders are under `apps/web/src/`.

<!-- docs-check: ignore -->
```text
main.tsx, App.tsx          entry: loads the index and the bundle, mounts the page
  -> app/                  the page: composes features, owns the URL hash and record mode
  -> shell/                error boundary and page chrome (imported by main.tsx and app/)
     app/ and features/ -> data/       pure selectors over a bundle
     app/ and features/ -> contract/   bundle types, schema, loader
     data/ -> contract/
```

| Layer | What it holds | May import |
| --- | --- | --- |
| `apps/web/src/contract/` | Bundle types, the zod schema (`schema.ts`), the loader that fetches and validates (`load.ts`) | nothing in the app |
| `apps/web/src/data/` | Pure functions over a `Bundle`: indexing, supply chains and tiers, claims, conflicts, places, processes, labels, formatting | `contract/` |
| `apps/web/src/features/<name>/` | One user-facing unit each: `illustration`, `globe`, `journey`, `evidence`. Its public API is its `index.ts` | `contract/`, `data/`, `hooks/` |
| `apps/web/src/app/` | The product page: the stage, the chapter captions, the method page, the top bar, the connector layer, hash and record-mode hooks | `contract/`, `data/`, `features/`, `hooks/`, `shell/` |
| `apps/web/src/shell/` | The error boundary and the page-level CSS that frames every page | nothing in the app |

The import rules are enforced by lint. `apps/web/eslint.config.js` sets two `no-restricted-imports` rules, and `npm run lint` fails on a breach:

- A feature may not import another feature, or anything in `app/`. Shared logic belongs in `apps/web/src/data/`, and the data goes into a feature through its props.
- `data/` and `contract/` may not import from `features/` or `app/`.

Rules that follow from this table:

- `data/` is pure: no React, no DOM, no fetching. Every rule about a bundle is tested there without rendering.
- A feature imports other features only through their `index.ts`, and in practice it does not import another feature at all.
- Nothing in `features/` or `data/` names a product. The product comes from the bundle.

## Loading and the entry

1. `main.tsx` imports the self-hosted fonts and the global styles, then renders `App`.
2. `App` loads `index.json` from the base path, then reads the product id from `?product=<id>`, or takes the first entry in the index.
3. `apps/web/src/contract/load.ts` fetches `<id>/bundle.json` and parses it with the zod schema. A load failure is shown as one of four plain messages (network, not found, invalid, server). The technical detail goes to the console, never to the page.
4. The page renders with the bundle as its only input. The same origin serves every request, which `connect-src 'self'` requires.

## The stage and its moving parts

The stage is the first screen: a 2.5D exploded illustration, a globe, and the journey controls with a caption. Four parts coordinate through their handles and a pure state machine.

**Journey state machine.** `apps/web/src/features/journey/buildJourney.ts` turns a bundle into an ordered list of steps: an intro, an explode step, then for each hero part a `part` step (who makes it and where) and, where there is a tier-3 chain, a `materials` step, then an overview. Each step's text is a claim statement, never invented prose. `reducer.ts` is pure: `next`, `prev`, `goto`, `play`, `pause` and `toggle`. `next` at the last step stops there rather than wrapping. `play` at the last step starts again from the first, which is how record mode loops. `useJourney.ts` runs the timer while playing. The journey starts paused, so nothing moves until a reader presses play.

**Keyboard.** Arrow keys are handled in two places. `apps/web/src/app/Stage.tsx` steps the journey with ArrowLeft and ArrowRight from anywhere in the stage, except while focus is on a part of the illustration. `apps/web/src/features/illustration/roving.ts` moves focus between the illustration's parts with the arrow keys, Home and End, and stops at the ends rather than wrapping. `JourneyControls.tsx` handles no arrow keys: Space and Enter are the browser's own button activation, so Space toggles playback only on the play button.

**Illustration handle.** `apps/web/src/features/illustration/ExplodedIllustration.tsx` is a forward ref. Its `IllustrationHandle.partRect(nodeId)` returns the on-screen box of a node's part or parts. The SVG is fetched from the same origin, passed through `sanitizeSvg.ts`, and mounted. Its parts are placed by `placements.ts` and `layout.ts`. The explode animation runs from `useExplodeClock.ts` and respects `prefers-reduced-motion`.

**Globe handle.** `apps/web/src/features/globe/GlobeView.tsx` is a forward ref whose `GlobeHandle.project(lat, lon)` returns screen pixels relative to the globe, or null. The 3D scene (`GlobeScene.tsx`, built on react-globe.gl and three) is loaded with `React.lazy`, so the globe is a separate chunk that the first paint does not wait for. `buildGlobeData(bundle, {activeNodeIds, activePlaceIds, activeRouteIds})` decides the points and arcs. Three kinds of line are drawn, and each is explained in words in the legend:

- a **cited** line, solid orange, where a source ties two places together for this product or these companies;
- a **probable** line, dashed ink, which is industry-level;
- a **possible path**, a faint dotted hairline from each located upstream place to the place of purchase. It is derived in the app only, is never stored, and means "if it came from here, it travelled about this far". It carries no arrowhead and no animation (E2).

A candidate site (E1) is a hollow ring, not a line. When the browser has no WebGL, `supportsWebGL` in `webgl.ts` selects a static fallback. The probe releases its context at once, because browsers cap how many a page may hold.

**Connectors.** `apps/web/src/app/useConnectorLayer.ts` draws the leader lines that join the highlighted part on the illustration to the highlighted places on the globe. It reads both handles on each animation frame, and it stops when the stage is not visible.

**Evidence drawer.** `apps/web/src/features/evidence/EvidenceDrawer.tsx` is a modal dialog. It traps focus, closes on Escape, and makes the rest of the page inert. Opening it pauses the journey. `ClaimCard`, `Ledger`, `ConflictsPanel`, `GapsPanel` and `ProcessStrip` are the parts the drawer and the method page show.

**Step in the URL.** `apps/web/src/app/useStepHash.ts` keeps the current step's id in the URL hash, so a reader can link to a step.

**Record mode.** `?record=1` hides the top bar and footer and the sections below the stage. It starts the journey and loops it, holding each step for five seconds (the normal interval is six seconds, and the normal journey does not start itself). It is for recording a walkthrough.

## Performance decisions

- **Lazy globe.** The globe and three.js are a lazy chunk. The entry script and its preloads have a gzip budget, and all JavaScript has a second, larger one. Both budgets are set in the Makefile and checked by `make size`, which prints the measured sizes after a build.
- **Work stops when it cannot be seen.** `apps/web/src/app/useActivity.ts` follows an element with an `IntersectionObserver` and the page visibility, and it stops the render loops and frames while either says the stage is away. The idle-cursor listeners are passive.
- **Stable layout.** The end-to-end suite walks the whole journey and checks that the layout shift stays under 0.02. It checks that the stage fits 1440 by 900 and 1920 by 1080, that the journey controls are visible without scrolling at 1280 by 720 and 1024 by 768, that the page height stays within budget at 1440 and 390 wide, and that the mobile page does not scroll sideways.
- **Motion.** `apps/web/src/hooks/usePrefersReducedMotion.ts` gives every animation a static alternative.

## Accessibility decisions

- One `h1` per page, a skip link as the first focus stop, and the caption is not a live region, so a playing journey does not read out every statement.
- Every control is keyboard-reachable with a visible focus ring. The illustration is one tab stop, with arrow-key movement between parts.
- A probable item is labelled in words ("Probable: typical for the industry, not confirmed for this bike"), never by colour or dash alone.
- Each mark in the legend has its meaning in words, and the globe legend gives each of its four names with a full definition.
- `apps/web/e2e/accessibility.spec.ts` runs `@axe-core/playwright` against the initial state, a mid-journey part step and the open evidence drawer, with the WCAG 2 A and AA rules, and fails on any violation. The role, focus and text assertions in the other end-to-end specs cover the rest.

## Security and the page

- **Content Security Policy.** `apps/web/index.html` sets a policy meta tag: `default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'none'`, and `connect-src 'self'`. `style-src` allows `'unsafe-inline'`, because React sets inline `style` attributes for positioned labels. The meta tag cannot set `frame-ancestors`. [SECURITY.md](SECURITY.md) has the full list.
- **Fonts are self-hosted.** `apps/web/src/styles/fonts.css` imports `@fontsource` packages for Newsreader, DM Sans and DM Mono, so no font request leaves the origin. Every face uses `font-display: swap`.
- **Text, not markup.** Bundle strings are rendered as text. The only markup that reaches the page is the illustration, and it passes through the sanitizer first.
- **Design tokens.** `apps/web/src/styles/tokens.css` holds the colours and type scale. Components take colours from tokens, never as literals.

## Test strategy

| Level | Tool | Where | What it covers |
| --- | --- | --- | --- |
| Unit | Vitest, jsdom | next to the code, `apps/web/src/**/*.test.ts` | `contract/`, `data/` and the pure `journey` logic. The coverage thresholds are in `apps/web/vite.config.ts` (see below) |
| Component | Vitest, Testing Library | next to each component, `*.test.tsx` | one feature's behaviour with its props, including the keyboard and focus rules |
| Integration | Vitest | `apps/web/src/App.test.tsx`, `apps/web/src/app/*.test.{ts,tsx}`, `apps/web/src/test/fixture-sync.node.test.ts` | the page with a fixture bundle, the step and record logic, and the check that the test fixture matches the schema |
| End to end | Playwright | `apps/web/e2e/` against `vite preview` on the built `dist` | the page loads without an alert or a console error, the journey, the drawer, the layout budgets above, record mode, the axe scan, and the focus and role rules above. The sub-path project builds its own copy under a base path |
| Data gate | pytest and the Python gate | `packages/validator` | every bundle and the web test fixture; the rules in CONTRACT.md |
| Determinism | `make data-check` | `scripts/` | the committed bundle, index and illustration match what the scripts build |

Coverage thresholds, from `apps/web/vite.config.ts`, are global: 85% lines, 90% functions, 85% statements and 80% branches. The contract and the data layer (`apps/web/src/contract/` and `apps/web/src/data/`) must each reach 95% of lines. `make test-web` prints the figures the suite reaches.

The web test fixture is `apps/web/src/test/fixtures/` (`testBikeBundle`), and it is a small, fully fictional bundle that the gate also checks. Tests use it, not the real product, so a change to the product's data does not move a unit test.

The intentional-throw tests (the globe failure in `App.test.tsx` and the empty-steps check in `useJourney.test.ts`) silence exactly the expected error and assert that it was raised. Any other error still reaches the console.

## Build

`predev` and `prebuild` copy `data/products` into `apps/web/public/products` with `scripts/sync_products.py`, so the app always serves what the repository holds. `npm run build` runs `tsc --noEmit` and then `vite build`. The base path comes from `SCV_BASE`, which the Pages workflow sets for a project site. The output is a static `apps/web/dist` folder, which the deploy workflow uploads to GitHub Pages.
