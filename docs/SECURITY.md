# Security

## Reporting a problem

Do not open a public issue for a security problem. Once the repository is on GitHub, use **Security, then Report a vulnerability** (private vulnerability reporting). Until then, contact the maintainer, @BryceCapuano2020, directly.

Supported version: the current `main` branch. It is the only version that is built and deployed.

## Threat model

The site is static. It has no server, no accounts, no API and no database, and it holds no secrets. The risk is in content that the site renders, and in the build that writes the pages from that content.

Untrusted inputs are:

- **Bundle JSON** in `data/products/<id>/bundle.json`. Its strings reach the page as text and as links, and into the head of each item page as meta tags and JSON-LD.
- **Illustration SVG** beside each bundle. It is parsed and drawn in the page, and it is drawn into each share image at build time.
- **The catalog's derived data**, `catalog.json`, which the build writes from the bundles and the index.
- **Captured publisher pages** under `research/<id>/raw/`, which are read only by the researcher's tools and never by the site. Their text reaches a bundle only through a quote that the merge checks against the excerpt.

Controls:

- **Integrity gate.** The Python gate (`packages/validator`) checks every bundle and both web test fixtures in CI and in `make validate-data`. The app validates each bundle with zod (`apps/web/src/contract`) before it uses it. A bundle that the gate rejects does not reach `main`.
- **JSON.** The Python tools read every bundle and the index with a loader that rejects duplicate keys (`scripts/check_products.py`, `scripts/merge_findings.py` and the validator). The browser reads the same files with `JSON.parse`, which keeps the last of two equal keys, so the app depends on the gate having run. A duplicate key cannot reach `main` through CI.
- **SVG checks.** `scripts/check_products.py` rejects `script`, `foreignObject`, event-handler attributes and any `href` that points outside the file. At runtime, `apps/web/src/features/illustration/sanitizeSvg.ts` removes the elements that can run code, pull in another document or animate an attribute (`script`, `foreignObject`, `style`, `iframe`, `object`, `embed`, `link`, `meta`, the animation elements), the page's own `title` and `desc`, any `xml:base`, and any `href` or `url()` that points outside the file, before the SVG is inserted. The share-image renderer uses the same sanitiser, so an image holds only what the page would show.
- **Escaping of the head.** Every value written into an item page's head is HTML-escaped (`&`, `<`, `>`, `"` and `'`), so a title or summary cannot end an attribute or add an element.
- **JSON-LD.** The item page's JSON-LD block (a script element of the JSON-LD type) is the JSON of the study's metadata, with each `<` written as the escape `\u003c`, so no string in the bundle can end the script element early. A JSON-LD block is data and is not executed, so the script policy does not apply to it.
- **Content Security Policy.** `apps/web/index.html` sets a CSP meta tag with `default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'none'`, `connect-src 'self'`, `worker-src 'self'`, and `img-src` and `font-src` limited to `'self'` and `data:`. The build writes the same tag into 404.html, the catalog and every item page, which the built output confirms. Two directives are looser than the rest. `style-src` allows `'unsafe-inline'` because React sets inline `style` attributes for positioned labels, and the globe's labels are positioned the same way. Fonts are self-hosted, so no font origin is allowed. GitHub Pages cannot set response headers, so the policy is a meta tag. It therefore cannot set `frame-ancestors`, and it does not protect against clickjacking.
- **Links.** A source link is shown only when its address is http or https (`safeHref` in `apps/web/src/features/evidence/links.ts`). It opens in a new tab with `rel="noreferrer noopener"`. The page makes no request to a source. A reader reaches one only by following its link.
- **Link checks.** The weekly `links.yml` runs `lychee` with `fail: false`. It reports dead links and gates nothing. The weekly `revalidate.yml` runs the same check, and compares the broken links with the list of acknowledged links in each study's `verification.json`. A new broken link, or an acknowledgement past its review date, fails that run, which is visible and opens nothing.
- **Research tooling.** `scripts/capture_source.py` accepts only http(s) URLs, refuses any host whose addresses are not globally routable (checked again on every redirect), follows at most five redirects, stops at 10 MB or after 60 seconds, and records every refusal and failure. It does not bypass a TLS error, a certificate error or a bot check. A captured page is kept as bytes and is never executed.

### Third-party requests

On 2026-10-10 the built site was searched for absolute URLs in its JavaScript, CSS, HTML, JSON and XML. The page makes no request outside its origin. The matches fall into four groups, and none is a request:

- XML and SVG namespace identifiers in the code (`http://www.w3.org/2000/svg`, `.../1999/xhtml`, `.../1999/xlink`, and the MathML and XML namespaces), which the browser never fetches.
- Vocabulary and schema identifiers: the `@context` of each item's JSON-LD names `schema.org`, and a schema library writes `json-schema.org` into its own output. These are names, which the page never fetches. The React error-message link is text in an error path.
- The `canonical` and `og:url` values of a local build, which name `http://localhost:4173` until `SCV_SITE_ORIGIN` is set. The deployed site names its Pages origin instead.
- The source addresses in `products/*/bundle.json` and `catalog.json`, which are data. A reader sees them as links, and follows one only by choosing it.

The check is repeatable: `make build`, then search `apps/web/dist` for `https?://` in the files that the browser loads. A new third-party request needs a decision in this document.

### The share images

The share images are rendered in Chromium at build time (`apps/web/scripts/render-share-images.js`). The image is a page built from the study's own strings: the title, category, summary, date and counts, each HTML-escaped, and the sanitised illustration. The page's fonts come from the site's own packages, and a route serves them to the page, so no font is fetched from the network. The page contains no other external reference. The renderer does not yet block every other request the page might make. Escaping is what keeps a bundle string from adding one, and blocking every request the renderer does not serve is a hardening step that the renderer should take.

## Repository controls

These are settings, not files in the repository. They must be enabled by the owner:

- **Secret scanning** and **push protection**: Settings, Code security.
- **Dependabot alerts** and the dependency graph, which dependency review (on pull requests) needs.
- **Pages source**: GitHub Actions. The `github-pages` environment allows deployments from `main` only.

The CI workflows pin every action to a full commit SHA, install npm packages with `--ignore-scripts`, and give each job `contents: read` unless it needs more. Deployment uses OpenID Connect (`id-token: write`) and no stored secret. `make browsers` installs the Playwright browser on demand and is not run by `npm ci`.

The Lighthouse job runs `@lhci/cli` at the version pinned in the Makefile (`LHCI_VERSION`), through `npx`, and it uses the Chromium that `make browsers` installs, as the e2e and deploy jobs do. Its reports are written to the runner and uploaded as a workflow artifact. Its upload target is `filesystem`, so no report is sent to a public store.
