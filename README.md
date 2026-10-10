# Supply Chain Visualizer

A personal, evidence-first atlas of how a product comes together. The first record is an X-LAB RS7 mechanical build purchased at Sports Basement Presidio. Its published specifications are a starting point; individual installed parts and the bicycle's assembly plant still need inspection or traceability evidence.

The MVP includes an interactive bike schematic, a relationship graph, a map of contextual places, a searchable component ledger, and an evidence inspector. Every claim retains its source URL, exact short quotation, location in the source, capture timestamp, scope, status, and excerpt hash. Conflicting regional builds stay visible. The downloadable bundle is the original JSON returned by the API.

## Run locally

Requires Python 3.10 or later. There are no third-party runtime dependencies, account requirements, or frontend build steps.

```sh
cd /Users/brycecapuano/PersonalProjects/SupplyChainVisualizer
python3 -m backend.publish data/products/xlab-rs7.json
python3 -m backend.server
```

Open <http://127.0.0.1:8080>. Publishing above means copying a checked record into the local database; it does not upload or deploy anything. The server binds to loopback. `SCV_PORT` changes the port, and `SCV_STORE_PATH` changes the private SQLite file location.

For the private review panel, set a secret before starting the server. A token generated this way exists only in your shell environment:

```sh
export SCV_ADMIN_TOKEN="$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')"
python3 -m backend.server
```

Retrieve the generated token in your own terminal with `printf '%s\n' "$SCV_ADMIN_TOKEN"`, then use the **Private review** control to enter it and select a draft JSON file. Import runs the integrity gate; publication is a separate action. The browser keeps the token in memory. Without `SCV_ADMIN_TOKEN`, all admin API routes reject access. Local drafts and published records are stored separately in `var/private/bundles.sqlite3`, which is ignored by version control.

## Source lineage

```text
Publisher / owner evidence
  → capture + timestamp + immutable original when reachable
  → exact excerpt snapshot + SHA-256
  → atomic claim + source locator + scope + status
  → private draft → deterministic linkage gate → review
  → published bundle → evidence inspector → unchanged export
```

The [bundle contract](docs/CONTRACT.md) defines each link. The [seed evidence notes](docs/SEED_EVIDENCE.md) explain which captures exist, how the first record was prepared, and what remains unknown. The [first-pass report](docs/rs7-first-pass.md) is background research, not the application's authoritative claim ledger.

The gate checks identifiers, references, timestamps, snapshot hashes, exact quote containment, source/snapshot linkage, inference cycles, and reciprocal conflicts. It rejects several common evidence/scope errors, including laundering brand statements into independent documentation. It runs again immediately before publication.

**A passing gate verifies retained evidence linkage, not real-world truth.** It cannot establish that a publisher is accurate, independently authenticate an agent-authored excerpt, or prove that every sentence is supported by its quote. Reviewers still need to open sources and assess entailment. A snapshot hash is a tamper-detection identifier, not a signature from the publisher. The bundle hash identifies canonical JSON content; raw file/export byte identity is checked separately.

The public bundle contains short evidence excerpts. Full fetched pages stay in the private, ignored `research/` workspace. Where source capture fails, record the failure and preserve the exact browser/web extraction received; do not claim a full-page archive exists. Map positions are approximate context rather than surveyed factory coordinates. No shipping route is inferred from a company's footprint.

## Add another product

Use [the structured research job](agents/research/PROMPT.md) with the product, build, selling region, and any owner evidence. Write a new bundle under `data/products/`; preserve conflicting specs and use explicit unknowns for missing origin/OEM information. A researcher should submit a private draft for source review before publishing.

Capture reachable source bytes and a private acquisition manifest with:

```sh
python3 scripts/capture_source.py https://example.com/product \
  --product product-slug --source source-id
python3 -m backend.integrity data/products/product-slug.json
```

For the RS7's locally captured originals, `python3 scripts/audit_captures.py data/products/xlab-rs7.json --manifest research/xlab-rs7/captures.jsonl` checks raw and extracted-text hashes and compares each quote with available captured text. Layout differences or changed pages are flagged for manual review. Uncaptured sources remain explicit; this audit does not replace source review.

Public endpoints are `GET /api/products`, `GET /api/products/{id}`, and `GET /api/products/{id}/integrity`. Authenticated draft/import/publication endpoints are documented in the contract. The first frontend is centered on the RS7; the underlying API/store supports multiple products.

## Verify

```sh
python3 -m unittest discover -s tests -v
python3 -m backend.integrity data/products/xlab-rs7.json
```

Tests cover evidence tampering, invalid citations and scopes, inference/conflict failures, authentication, private draft isolation, publication, and exact JSON preservation. Browser QA checks the schematic, tabs, evidence drawers, responsive layout, and byte-identical export.

For optional browser QA with Playwright installed in your environment, run `node scripts/check_browser.cjs`. It starts and stops a temporary server/database, checks source fidelity through browser import and export, and saves screenshots in a temporary directory. Set `NODE_PATH` if Playwright is supplied by an external runtime, or `SCV_CHROME_CHANNEL=chrome` to use installed Chrome. The [validation record](docs/VALIDATION.md) records the checks performed on the first bundle.

## Next boundary

This is a local MVP. The intended hosted architecture is a publicly readable frontend plus a private research/review backend. Before hosting, add a deployment-specific authentication and access boundary, publish immutable bundle versions, and serve only approved artifacts. A useful next research step for this bicycle is to record visible component model numbers and origin labels, then attach those photographs as owner-unit evidence.
