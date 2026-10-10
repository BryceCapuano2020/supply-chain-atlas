# Security

## Reporting a problem

Do not open a public issue for a security problem. Once the repository is on GitHub, use **Security, then Report a vulnerability** (private vulnerability reporting). Until then, contact the maintainer, @BryceCapuano2020, directly.

Supported version: the current `main` branch. It is the only version that is built and deployed.

## Threat model

The site is static. It has no server, no accounts, no API and no database, and it holds no secrets. The risk is in content that the site renders.

Untrusted inputs are:

- **Bundle JSON** in `data/products/<id>/bundle.json`. Its strings reach the page as text and as links.
- **Illustration SVG** beside each bundle. It is parsed and drawn in the page.

Controls:

- **Strict JSON.** Bundles and the product index are read with a loader that rejects duplicate keys (`scripts/check_products.py`, and the validator).
- **Schema and integrity gate.** The app validates each bundle with zod (`apps/web/src/contract`) before use. CI runs the Python integrity gate (`packages/validator`) on every bundle and on the web test fixture.
- **SVG checks.** `scripts/check_products.py` rejects `script`, `foreignObject`, event-handler attributes and any `href` that points outside the file. At runtime `apps/web/src/features/bike/sanitizeSvg.ts` removes the same classes of content and any external reference before the SVG is inserted.
- **Content Security Policy.** `apps/web/index.html` sets a CSP meta tag: `default-src 'self'`, no `object-src`, `base-uri 'self'`, `form-action 'none'`, and `connect-src 'self'`. GitHub Pages cannot set response headers, so the policy is a meta tag and cannot set `frame-ancestors`.
- **Links.** Source links point to publisher URLs. The weekly link report (`.github/workflows/links.yml`) reports dead links and does not gate anything.

## Repository controls

These are settings, not files in the repository. They must be enabled by the owner:

- **Secret scanning** and **push protection**: Settings, Code security.
- **Dependabot alerts** and the dependency graph, which dependency review (on pull requests) needs.
- **Pages source**: GitHub Actions. The `github-pages` environment allows deployments from `main` only.

The CI workflows pin every action to a full commit SHA, install npm packages with `--ignore-scripts`, and give each job `contents: read` unless it needs more. Deployment uses OpenID Connect (`id-token: write`) and no stored secret.
