# Security

## Reporting a problem

Do not open a public issue for a security problem. Once the repository is on GitHub, use **Security, then Report a vulnerability** (private vulnerability reporting). Until then, contact the maintainer, @BryceCapuano2020, directly.

Supported version: the current `main` branch. It is the only version that is built and deployed.

## Threat model

The site is static. It has no server, no accounts, no API and no database, and it holds no secrets. The risk is in content that the site renders.

Untrusted inputs are:

- **Bundle JSON** in `data/products/<id>/bundle.json`. Its strings reach the page as text and as links.
- **Illustration SVG** beside each bundle. It is parsed and drawn in the page.
- **Captured publisher pages** under `research/<id>/raw/`, which are read only by the researcher's tools and never by the site. Their text reaches a bundle only through a quote that the merge checks against the excerpt.

Controls:

- **Strict JSON.** Bundles and the product index are read with a loader that rejects duplicate keys (`scripts/check_products.py`, and the validator).
- **Schema and integrity gate.** The app validates each bundle with zod (`apps/web/src/contract`) before use. CI runs the Python integrity gate (`packages/validator`) on every bundle and on the web test fixture.
- **SVG checks.** `scripts/check_products.py` rejects `script`, `foreignObject`, event-handler attributes and any `href` that points outside the file. At runtime, `apps/web/src/features/illustration/sanitizeSvg.ts` removes the same classes of content and any external reference before the SVG is inserted.
- **Content Security Policy.** `apps/web/index.html` sets a CSP meta tag with `default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'none'`, `connect-src 'self'`, `worker-src 'self'`, and `img-src` and `font-src` limited to `'self'` and `data:`. Two directives are looser than the rest. `style-src` allows `'unsafe-inline'` because React sets inline `style` attributes for positioned labels and the globe. Fonts are self-hosted, so no font origin is allowed. GitHub Pages cannot set response headers, so the policy is a meta tag. It therefore cannot set `frame-ancestors`, and it does not protect against clickjacking.
- **Links.** Source links point to publisher URLs. The weekly link check (`.github/workflows/links.yml`) runs `lychee` with `fail: false`. It reports dead links and gates nothing.
- **Research tooling.** `scripts/capture_source.py` accepts only http(s) URLs, refuses any host whose addresses are not globally routable (checked again on every redirect), follows at most five redirects, stops at 10 MB or after 60 seconds, and records every refusal and failure. It does not bypass a TLS error, a certificate error or a bot check. A captured page is kept as bytes and is never executed.

## Repository controls

These are settings, not files in the repository. They must be enabled by the owner:

- **Secret scanning** and **push protection**: Settings, Code security.
- **Dependabot alerts** and the dependency graph, which dependency review (on pull requests) needs.
- **Pages source**: GitHub Actions. The `github-pages` environment allows deployments from `main` only.

The CI workflows pin every action to a full commit SHA, install npm packages with `--ignore-scripts`, and give each job `contents: read` unless it needs more. Deployment uses OpenID Connect (`id-token: write`) and no stored secret. `make browsers` installs the Playwright browser on demand and is not run by `npm ci`.
