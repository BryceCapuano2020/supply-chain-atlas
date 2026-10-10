## What

## Why

## How verified

- CI run: <!-- link the green run, or say why it is not green yet -->
- [ ] `make ci` passes locally, or CI is the authority for this change.

## Catalog checklist

Complete this when the PR adds a study, or changes one's bundle, catalog fields or illustration. Otherwise delete it.

- [ ] New study: `research/<id>/meta.json` has a `number` that no other study has (`data/products/index.json` lists them), a `category`, a one-sentence `summary`, and lead claims for every hero part.
- [ ] Illustration: `data/products/<id>/illustration.svg` has one `part-` group for each part in the bundle, `make illustration-check ID=<id>` passes, and `make validate-data` passes (docs/ILLUSTRATIONS.md).
- [ ] Lead claims: each is about its node or an upstream node, and none has the status `unknown`.
- [ ] Share image renders: `SCV_SHARE_IMAGES=1 make build` writes `apps/web/dist/share/<id>.png`, and it reads well.
- [ ] Revision: `revised_at` is updated, and `research/<id>/CHANGELOG.md` has its entry (docs/CONTRIBUTING.md, Each item's study).

## Evidence checklist

Complete this when the PR touches a bundle, a claim or the evidence pipeline. Otherwise delete it.

- [ ] No `probable` claim is pinned on a named company, plant or actor node.
- [ ] Every new or changed quote is an exact substring of the captured excerpt in its bundle. The validator checks this against the bundle, so the excerpt in the bundle is what a reviewer can see. The full capture in `research/` is not in the repository.
- [ ] Every `cited` claim names the source and locator that say it, and nothing broader.
- [ ] Every statement follows the house style in docs/CATALOG.md, and says no more than its quote.
