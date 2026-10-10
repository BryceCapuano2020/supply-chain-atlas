# Bundle contract, version 2.0

Each product is one bundle at `data/products/<id>/bundle.json`, with its illustration file beside it. The bundle is the only place product-specific facts live. The app is product-agnostic: nothing in the code may name a product.

The site is static. There is no server, API, admin token or database. `scripts/sync_products.py` copies `data/products/**` into the web app. The integrity gate (`packages/validator`, package `scv_validator`) runs in CI and through `make validate-data`. It is not part of `vite build`. A bundle that fails the gate fails CI.

## Shape

The example below is illustrative. It is not a real product, and `example.com` stands in for real publishers. It is complete: every top-level key is present, and it passes the rules in this document.

```json
{
  "schema_version": "2.0",
  "id": "example-bike",
  "title": "Example Bike",
  "subtitle": "Illustrative record, not a real product",
  "researched_at": "2026-10-10T03:00:00Z",
  "product_scope": "Illustrative example for this contract; no real product is described",
  "hero_node_ids": ["frame"],
  "illustration": {
    "asset": "illustration.svg",
    "view_box": [1000, 600],
    "parts": [
      { "node_id": "frame", "group_id": "frame", "explode": { "dx": 0, "dy": -40 } }
    ]
  },
  "sources": [
    {
      "id": "maker-spec",
      "title": "Example Bike specifications",
      "publisher": "Example Cycles",
      "url": "https://example.com/bike",
      "kind": "manufacturer",
      "retrieved_at": "2026-10-10T03:00:00Z"
    },
    {
      "id": "trade-frames",
      "title": "Frame materials overview",
      "publisher": "Example Trade Journal",
      "url": "https://example.com/frame-materials",
      "kind": "industry_reporting",
      "retrieved_at": "2026-10-10T03:00:00Z"
    }
  ],
  "snapshots": [
    {
      "id": "maker-spec-excerpt",
      "source_id": "maker-spec",
      "original_url": "https://example.com/bike",
      "capture_method": "web_extraction",
      "retrieved_at": "2026-10-10T03:00:00Z",
      "content": "Frame: carbon fiber front triangle.",
      "sha256": "dc8cc99c324e93fdd36c94497bfed16ddc59d8160952f383f87f5f4833c0cec2"
    },
    {
      "id": "trade-frames-excerpt",
      "source_id": "trade-frames",
      "original_url": "https://example.com/frame-materials",
      "capture_method": "web_extraction",
      "retrieved_at": "2026-10-10T03:00:00Z",
      "content": "Road bike frames are commonly made from carbon fiber.",
      "sha256": "276afdc0c07cd117741503ba6b7c953586f36d62cb81982f51650d7635d5a05e"
    }
  ],
  "nodes": [
    { "id": "bike", "label": "Bike", "kind": "product", "category": "road bike", "chain_tier": 0, "claim_ids": [] },
    { "id": "frame", "label": "Frame", "kind": "component", "category": "frameset", "chain_tier": 1, "claim_ids": ["frame-spec"], "hotspot": { "x": 40, "y": 50 } },
    { "id": "frame-material", "label": "Carbon fiber", "kind": "material", "category": "material", "chain_tier": 3, "claim_ids": ["frame-typical"] }
  ],
  "claims": [
    {
      "id": "frame-spec",
      "subject_id": "frame",
      "predicate": "frame_material",
      "value": "carbon fiber",
      "statement": "The example manufacturer lists a carbon fiber frame.",
      "status": "manufacturer_claim",
      "scope": "published_build",
      "tier": "cited",
      "citations": [
        { "source_id": "maker-spec", "snapshot_id": "maker-spec-excerpt", "locator": "Specification table, Frame row", "quote": "Frame: carbon fiber front triangle." }
      ],
      "premise_claim_ids": [],
      "conflicts_with": []
    },
    {
      "id": "frame-typical",
      "subject_id": "frame-material",
      "predicate": "typical_material",
      "value": "carbon fiber",
      "statement": "Carbon fiber is a common frame material for road bikes.",
      "status": "industry_typical",
      "scope": "industry_context",
      "tier": "probable",
      "citations": [
        { "source_id": "trade-frames", "snapshot_id": "trade-frames-excerpt", "locator": "Opening paragraph", "quote": "Road bike frames are commonly made from carbon fiber." }
      ],
      "premise_claim_ids": [],
      "conflicts_with": []
    }
  ],
  "edges": [
    { "id": "frame-in-bike", "source": "frame", "target": "bike", "relationship": "part_of", "claim_ids": ["frame-spec"] },
    { "id": "material-in-frame", "source": "frame-material", "target": "frame", "relationship": "made_from", "claim_ids": ["frame-typical"] }
  ],
  "places": [],
  "processes": [],
  "routes": [],
  "chapters": [
    { "id": "frame", "title": "A frame takes shape", "node_ids": ["frame", "frame-material"], "claim_ids": ["frame-spec", "frame-typical"] }
  ],
  "gaps": [
    { "id": "frame-factory", "title": "Frame factory not named", "description": "No source in this example names the factory that made the frame.", "node_ids": ["frame"] }
  ]
}
```

Top-level keys: `schema_version`, `id`, `title`, `subtitle`, `researched_at`, `product_scope`, `hero_node_ids`, `illustration`, `sources`, `snapshots`, `nodes`, `claims`, `edges`, `places`, `processes`, `routes`, `chapters`, `gaps`. Every key is required. Arrays may be empty.

### Other records

| Record | Fields |
| --- | --- |
| `sources[]` | `id`, `title`, `publisher`, `url`, `kind`, `retrieved_at`. `url` is an exact http(s) URL, or null for an `owner_statement` or `owner_anecdote` source (D1). |
| `snapshots[]` | `id`, `source_id`, `original_url`, `capture_method`, `retrieved_at`, `content`, `sha256`. |
| `citations[]` (inside a claim) | `source_id`, `snapshot_id`, `locator`, `quote`. |
| `claims[]` | `id`, `subject_id`, `predicate`, `value`, `statement`, `status`, `scope`, `tier`, `citations`, `premise_claim_ids`, `conflicts_with`. |
| `nodes[]` | `id`, `label`, `kind`, `category`, `chain_tier`, `claim_ids`, optional `hotspot` (`x`, `y` in percent of the illustration view box). |
| `edges[]` | `id`, `source`, `target`, `relationship`, `claim_ids`. |
| `places[]` | `id`, `label`, `lat`, `lon`, `country`, `precision`, `role`, `claim_ids`, `node_ids`, optional `coordinate_note`. |
| `processes[]` | `id`, `node_id`, `order`, `title`, `summary`, `place_id` (or null), `claim_ids`. |
| `routes[]` | `id`, `from_place_id`, `to_place_id`, `mode`, `node_ids`, `claim_ids`, `tier`. |
| `chapters[]` | `id`, `title`, `node_ids`, `claim_ids`. |
| `gaps[]` | `id`, `title`, `description`, `node_ids`. |
| `illustration` | `asset` (file name beside `bundle.json`), `view_box` (`[width, height]`), `parts[]` of `{node_id, group_id, explode: {dx, dy}}`. A node may have several parts; each `group_id` is unique (D4). |

Enumerations:

- Node `kind`: `product`, `component`, `actor`, `facility`, `material`.
- Claim `status`: `documented`, `manufacturer_claim`, `inferred`, `anecdotal`, `owner_reported`, `unknown`, `industry_typical`.
- Claim `scope`: `published_build`, `company_context`, `owner_unit`, `other_units`, `industry_context`.
- Claim `tier`: `cited`, `probable`.
- Source `kind`: `manufacturer`, `retailer`, `government`, `reportage`, `regulatory_mirror`, `owner_anecdote`, `owner_statement`, `contractor`, `industry_reporting`, `manufacturer_catalog`, `industry_data`, `trade_statistics`, `government_data`.
- Route `mode`: `sea`, `air`, `road`, `rail`, `unknown`.

## Semantics

- `chain_tier`: `0` is the finished product, `1` a component on the product, `2` where or by whom a component is made, `3` a raw or intermediate material and where it is made.
- Edges point from upstream to downstream (D5): `source` is the maker, material or supplier, and `target` is the thing it feeds. `relationship` is a short label.
- An edge has no stored tier. Its tier is derived (D2): `cited` only if every one of its claims is `cited`. If any claim is `probable`, the edge is `probable`. An edge with no resolvable claims is `probable`.
- A route stores its `tier`, which must follow the same rule (R7).
- `illustration.asset` is a plain file name beside `bundle.json`. Each part's `group_id` is the `id` of an SVG `<g>` in that file. `explode` is the offset, in view-box units, that the part moves when the bike is exploded. A node may have several parts, for example a front and a rear wheel.
- `hotspot` is in percent of the illustration view box, from 0 to 100.
- Labels and titles are navigation. Factual UI copy comes from `claims[].statement`.
- `researched_at` and every `retrieved_at` carry a timezone. Each snapshot records its own capture time, which may differ from its source's `retrieved_at`.

## Evidence tiers

Every claim has exactly one tier. The tier is fixed by status and scope (R2).

| | `cited` | `probable` |
| --- | --- | --- |
| Status | any except `industry_typical` | `industry_typical` |
| Scope | `published_build`, `company_context`, `owner_unit`, `other_units` | `industry_context` |
| Drawn in the app | solid | dashed, labelled as probable |
| May claim | A named source says this about this product, company or unit, within the scope given. | A material, process or component type is typical for this kind of product, according to industry or trade data. |
| May not claim | A general industry pattern. Origin of the owner's unit from company-context or other-owner evidence. Anything the quote does not say. | Any named company, plant, port or other actor as subject (R3, R10). A city or site, when only probable claims reach that place (R13). That this bike, or any specific unit, has the property. |
| Citations | At least one exact quote, from the source that says it. | At least one exact quote, from industry-level sources. Authoring guidance: `industry_reporting`, `industry_data`, `trade_statistics` or `government_data`. This kind rule is guidance, not one of R1 to R13. |

Statuses for `cited` claims: `documented` (independent source), `manufacturer_claim` (manufacturer or manufacturer catalogue), `inferred` (from listed premises), `anecdotal` (owner anecdote about another unit), `owner_reported` (the owner's own statement about their unit), `unknown` (an explicit gap). An unknown must say it is unknown, unverified or not established.

## Integrity rules

The gate reports every finding as `{code, path, message, severity: "error"}` and exits nonzero if there is any finding.

### Carried over from version 1

- Identifiers match `[A-Za-z0-9][A-Za-z0-9_-]{0,127}` and are unique within their array. Bundle `id` is the folder name (checked by `scripts/check_products.py`).
- Timestamps are ISO-8601 with a timezone.
- Source `kind` is from the list above. `title` and `publisher` are non-empty. `url` is an exact http(s) URL with no credentials, or null for an `owner_statement` or `owner_anecdote` source (D1). A null URL on any other kind is a finding.
- A snapshot references an existing source, and its `original_url` equals that source's `url` exactly. The two are null together, and only for an `owner_statement` or `owner_anecdote` source (D1). Each snapshot states its `capture_method`.
- Snapshot `content` is a short excerpt: non-empty and at most 20,000 characters. It is not a full-page archive. `sha256` is the SHA-256 of its exact UTF-8 content.
- A citation names an existing source and a snapshot of that same source, a non-empty `locator`, and a `quote` that is an exact substring of the snapshot content.
- Every status except `unknown` has at least one citation.
- `manufacturer_claim` cites a `manufacturer` or `manufacturer_catalog` source. `anecdotal` cites `owner_anecdote`. `owner_reported` cites `owner_statement`.
- `documented` is not supported only by manufacturer, manufacturer catalogue, owner-anecdote or owner-statement sources.
- An `owner_unit` claim that asserts origin (its predicate, value or statement mentions origin, manufacturing, factory, assembly, plant, "made in" or "country of") and is not `unknown` cites an `owner_statement`. Company-context evidence cannot establish origin for the owner's unit.
- `inferred` claims list at least one premise. Premises exist, and the premise graph has no cycle.
- `conflicts_with` links exist and are reciprocal.
- A claim's `subject_id` is an existing node, and that node lists the claim in `claim_ids`.
- Every node has a `claim_ids` array, possibly empty, whose entries exist. Hotspot `x` and `y` are numbers from 0 to 100.
- Every edge has existing endpoints, a non-empty `claim_ids` whose entries exist, and claims whose subject is one of its endpoints.
- Place coordinates are valid: latitude from -90 to 90, longitude from -180 to 180.
- Places, chapters and gaps reference existing nodes and claims.

### Added in version 2.0

- **R1** `schema_version` is `"2.0"`.
- **R2** `tier` is `probable` if and only if `status` is `industry_typical`, if and only if `scope` is `industry_context`. A probable claim has at least one citation, quote-checked like any other.
- **R3** A probable claim's subject node is not kind `actor` or `facility`. Industry-level statements may not be pinned on a named firm or plant.
- **R4** Node `kind` is one of the five kinds. `chain_tier`: `product` is 0, `component` is 1, `material` is 3, `facility` is 2 or 3, `actor` is null or 0 to 3.
- **R5** `places[].country` is an ISO 3166-1 alpha-2 code: two uppercase letters.
- **R6** Processes: unique `id`s. `node_id` exists. `order` is a positive integer, unique per node. `claim_ids` is non-empty and all exist. `place_id` is null or exists.
- **R7** Routes: unique `id`s. Both places exist and differ. `mode` is valid. `node_ids` is non-empty and all exist. `claim_ids` is non-empty and all exist. `tier` is `cited` only if every claim is `cited`; otherwise it must be `probable` (D2).
- **R8** `hero_node_ids` is non-empty. Each entry exists and is kind `component`.
- **R9** `illustration.asset` is a non-empty plain file name with no path separators. `view_box` is two positive numbers. Parts have unique `group_id`s. Each `node_id` exists and is kind `product` or `component`.
- **R10** An edge with any `probable` claim has no `actor` or `facility` endpoint (D3).
- **R11** `place_orphan`: every place lists at least one existing node in `node_ids`. Route and process place references are checked by R7 and R6: every id in `routes[].from_place_id` and `to_place_id`, and every non-null `processes[].place_id`, exists.
- **R12** `hero_without_part`: if `illustration.parts` is non-empty, every hero node has at least one part.
- **R13** `probable_place_precision`: a place reached only by probable claims has `precision` `country` or `region`. A place is reached through its own `claim_ids`, and through the processes and routes that name it, together with those records' `claim_ids`. Industry-level statements may not be pinned to a city or site.

## What the gate proves

A passing gate shows that the bundle is internally consistent and that its quotes appear in the retained excerpts. It does not show that a publisher is accurate, that a quote supports its statement, or that a snapshot is authentic. A snapshot hash identifies the excerpt; it is not a signature from the publisher. Reviewers still open the sources and judge whether each statement is supported.

## Running the gate

```sh
make validate-data
```

This checks every `data/products/*/bundle.json` with the validator, then runs `scripts/check_products.py`, which checks folder names, the index and the illustration files. CI runs the same checks in the `data` job. The pre-commit hook also runs the validator on any staged bundle.

The validator's own code is checked by `make lint` (ruff), `make typecheck` (mypy) and `make test` (pytest, with a coverage floor of 95%). Each runs from `packages/validator`, as CI's `validator` job does. The gate is not part of `vite build`.

## Decisions in version 2.0

- **D1** Null URLs. `sources[].url` and `snapshots[].original_url` may be null only for `owner_statement` and `owner_anecdote` sources. When both are present they must match.
- **D2** One tier rule. A route or edge is `cited` only if every supporting claim is `cited`. Any probable claim makes it `probable`.
- **D3** An edge with any probable claim may not join an actor or facility (R10).
- **D4** A node may have several illustration parts. `group_id` stays unique.
- **D5** Edge direction. `source` is upstream and `target` is downstream.
- **D6** The gate runs in CI and through `make validate-data`. It is not part of `vite build`.

## Appendix: finding codes

Every finding has `severity` `error`. The table lists each `code` the gate can report, with a one-line meaning. A test keeps this table equal to the codes the code emits.

| Code | Meaning |
| --- | --- |
| `bundle_type` | The bundle is not a JSON object. |
| `non_json_value` | The bundle holds a value that cannot be written as canonical JSON, such as NaN or a lone surrogate. |
| `invalid_id` | An id contains characters outside letters, digits, `_` and `-`, is too long, or looks like a path. |
| `entity_type` | An entry in a collection is not an object. |
| `duplicate_id` | Two entries in one collection share an id. |
| `required_array` | A top-level collection is missing or not an array. |
| `required_string` | A required top-level text field is missing or blank. |
| `invalid_timestamp` | A timestamp is not ISO-8601 with a timezone. |
| `missing_reference` | A reference names an id that does not exist, or is not a string. |
| `reference_array` | A field that must hold a list of references does not. |
| `source_title` | A source title is missing or blank. |
| `source_publisher` | A source publisher is missing or blank. |
| `source_kind` | A source kind is not in the contract list. |
| `source_url` | A source URL is not an exact http(s) URL, or is null or missing on a kind other than `owner_statement` or `owner_anecdote` (D1). |
| `snapshot_source` | A snapshot's `source_id` does not name an existing source. |
| `snapshot_url_mismatch` | A snapshot's `original_url` is missing or differs from its source's `url` (D1). |
| `snapshot_url_null` | A snapshot's `original_url` is null but its source is not `owner_statement` or `owner_anecdote` (D1). |
| `capture_method` | A snapshot's `capture_method` is missing or blank. |
| `snapshot_content` | A snapshot's content is empty, not a string, or not valid UTF-8. |
| `snapshot_too_large` | A snapshot's content is longer than 20,000 characters. |
| `snapshot_hash_mismatch` | A snapshot's `sha256` is not the SHA-256 of its exact content. |
| `citation_type` | A citation is not an object. |
| `citation_source` | A citation's `source_id` does not name an existing source. |
| `citation_snapshot` | A citation's `snapshot_id` does not name an existing snapshot. |
| `citation_linkage` | A citation's snapshot belongs to a different source. |
| `citation_locator` | A citation's locator is missing or blank. |
| `citation_quote` | A citation's quote is missing or empty. |
| `quote_mismatch` | A citation's quote is not an exact substring of its snapshot. |
| `manufacturer_status_source` | A `manufacturer_claim` cites no `manufacturer` or `manufacturer_catalog` source. |
| `anecdote_status_source` | An `anecdotal` claim cites no `owner_anecdote` source. |
| `owner_status_source` | An `owner_reported` claim cites no `owner_statement` source. |
| `evidence_laundering` | A `documented` claim is supported only by manufacturer or owner sources. |
| `claim_field` | A claim's predicate, value or statement is missing or blank. |
| `claim_status` | A claim's status is not in the contract list. |
| `claim_scope` | A claim's scope is not in the contract list. |
| `citations_array` | A claim's `citations` is not an array. |
| `claim_without_citation` | A sourced claim has no citation. |
| `unknown_certainty` | An `unknown` claim does not say the fact is unknown, unverified or missing. |
| `owner_origin_scope` | An `owner_unit` claim asserts origin without an `owner_statement` citation. |
| `premises_array` | A claim's `premise_claim_ids` is not an array. |
| `inference_without_premises` | An `inferred` claim names no premise. |
| `premise_cycle` | The premise graph contains a cycle. |
| `conflicts_array` | A claim's `conflicts_with` is not an array. |
| `conflict_not_reciprocal` | A conflict link is not matched by the claim it names. |
| `claim_subject` | A claim's `subject_id` does not name an existing node. |
| `claim_not_attached` | The subject node does not list the claim in its `claim_ids`. |
| `node_claims` | A node's `claim_ids` is missing or not an array. |
| `missing_claim` | A node's `claim_ids` names a claim that does not exist. |
| `hotspot` | A hotspot's `x` or `y` is not a number from 0 to 100. |
| `edge_node` | An edge endpoint does not name an existing node. |
| `edge_claims` | An edge has no supporting claim. |
| `edge_claim_subject` | An edge's claim has a subject that is not one of the edge's endpoints. |
| `place_coordinate` | A place's `lat` or `lon` is not a valid coordinate. |
| `schema_version_mismatch` | `schema_version` is not `"2.0"` (R1). |
| `claim_tier` | A claim's `tier` is not `cited` or `probable` (R2). |
| `tier_status_mismatch` | `tier`, `status` and `scope` do not agree on `probable` (R2). |
| `probable_claim_on_firm` | A probable claim's subject is an actor or facility (R3). |
| `node_kind` | A node's `kind` is not one of the five contract kinds (R4). |
| `bad_chain_tier` | A node's `chain_tier` does not match its kind (R4). |
| `bad_country` | A place's `country` is not two uppercase letters (R5). |
| `process_node` | A process step's `node_id` does not name an existing node (R6). |
| `process_order` | A process step's `order` is not a positive integer (R6). |
| `process_order_duplicate` | Two process steps on one node share an `order` (R6). |
| `process_claims` | A process step's `claim_ids` is missing, empty or names an unknown claim (R6). |
| `process_place` | A process step's `place_id` is neither null nor an existing place (R6, R11). |
| `route_place` | A route's `from_place_id` or `to_place_id` does not name an existing place (R7, R11). |
| `route_places_equal` | A route joins a place to itself (R7). |
| `route_mode` | A route's `mode` is not in the contract list (R7). |
| `route_nodes` | A route's `node_ids` is missing, empty or names an unknown node (R7). |
| `route_claims` | A route's `claim_ids` is missing, empty or names an unknown claim (R7). |
| `route_tier` | A route's `tier` is not `cited` or `probable` (R7). |
| `route_tier_mismatch` | A route's `tier` is not `cited` exactly when every claim is `cited` (R7, D2). |
| `hero_nodes` | `hero_node_ids` is missing or empty (R8). |
| `hero_node_unknown` | A hero id does not name an existing node (R8). |
| `hero_node_kind` | A hero node is not a `component` (R8). |
| `illustration` | `illustration` is missing or not an object (R9). |
| `illustration_asset` | `illustration.asset` is not a bare file name (R9). |
| `illustration_view_box` | `view_box` is not two positive numbers (R9). |
| `illustration_parts` | `illustration.parts` is not an array (R9). |
| `illustration_part` | An illustration part is not an object (R9). |
| `illustration_group_id` | A part's `group_id` is not a valid SVG id (R9). |
| `illustration_group_duplicate` | A `group_id` is used by more than one part (R9, D4). |
| `illustration_part_node` | A part's `node_id` does not name a product or component (R9). |
| `illustration_explode` | A part's `explode` lacks numeric `dx` and `dy` (R9). |
| `probable_edge_to_firm` | An edge with any probable claim joins an actor or facility (R10, D3). |
| `place_orphan` | A place lists no existing node in `node_ids` (R11). |
| `hero_without_part` | A hero node has no illustration part, although parts are listed (R12). |
| `probable_place_precision` | A place reached only by probable claims has a precision other than `country` or `region` (R13). |
