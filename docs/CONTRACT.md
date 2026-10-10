# Bundle contract, version 2.1

Each product is one bundle at `data/products/<id>/bundle.json`, with its illustration file beside it. The bundle is the only place product-specific facts live. The app is product-agnostic: nothing in the code may name a product.

The current version is 2.1. It adds a catalogue entry for each item: a catalog number, a category, a one-sentence summary, a revision time, editorial lead claims for each node, and two journey titles. Schema 2.0 bundles are still accepted, without those fields. The versioning policy is at the end of this document, in [Versioning policy](#versioning-policy).

The site is static. There is no server, API, admin token or database. `scripts/sync_products.py` copies `data/products/**` into the web app. The integrity gate (`packages/validator`, package `scv_validator`) runs in CI and through `make validate-data`. It is not part of `vite build`. A bundle that fails the gate fails CI.

## Shape

The example below is illustrative. It is not a real product, and `example.com` stands in for real publishers. It is complete: every top-level key is present, and it passes the rules in this document.

```json
{
  "schema_version": "2.1",
  "id": "example-bike",
  "title": "Example Bike",
  "subtitle": "Illustrative record, not a real product",
  "number": 99,
  "category": "Example road bicycle",
  "summary": "An illustrative record that shows each contract field; it describes no real product.",
  "researched_at": "2026-10-10T03:00:00Z",
  "product_scope": "Illustrative example for this contract; no real product is described",
  "journey": {
    "explode_title": "One part, one claim",
    "overview_title": "The sources"
  },
  "hero_node_ids": [
    "frame"
  ],
  "illustration": {
    "asset": "illustration.svg",
    "view_box": [
      1000,
      600
    ],
    "parts": [
      {
        "node_id": "frame",
        "group_id": "frame",
        "explode": {
          "dx": 0,
          "dy": -40
        }
      }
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
    {
      "id": "bike",
      "label": "Bike",
      "kind": "product",
      "category": "road bike",
      "chain_tier": 0,
      "claim_ids": []
    },
    {
      "id": "frame",
      "label": "Frame",
      "kind": "component",
      "category": "frameset",
      "chain_tier": 1,
      "claim_ids": [
        "frame-spec"
      ],
      "hotspot": {
        "x": 40,
        "y": 50
      },
      "lead_claim_ids": [
        "frame-spec"
      ]
    },
    {
      "id": "frame-material",
      "label": "Carbon fiber",
      "kind": "material",
      "category": "material",
      "chain_tier": 3,
      "claim_ids": [
        "frame-typical"
      ]
    }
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
        {
          "source_id": "maker-spec",
          "snapshot_id": "maker-spec-excerpt",
          "locator": "Specification table, Frame row",
          "quote": "Frame: carbon fiber front triangle."
        }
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
        {
          "source_id": "trade-frames",
          "snapshot_id": "trade-frames-excerpt",
          "locator": "Opening paragraph",
          "quote": "Road bike frames are commonly made from carbon fiber."
        }
      ],
      "premise_claim_ids": [],
      "conflicts_with": []
    }
  ],
  "edges": [
    {
      "id": "frame-in-bike",
      "source": "frame",
      "target": "bike",
      "relationship": "part_of",
      "claim_ids": [
        "frame-spec"
      ]
    },
    {
      "id": "material-in-frame",
      "source": "frame-material",
      "target": "frame",
      "relationship": "made_from",
      "claim_ids": [
        "frame-typical"
      ]
    }
  ],
  "places": [],
  "processes": [],
  "routes": [],
  "chapters": [
    {
      "id": "frame",
      "title": "A frame takes shape",
      "node_ids": [
        "frame",
        "frame-material"
      ],
      "claim_ids": [
        "frame-spec",
        "frame-typical"
      ]
    }
  ],
  "gaps": [
    {
      "id": "frame-factory",
      "title": "Frame factory not named",
      "description": "No source in this example names the factory that made the frame.",
      "node_ids": [
        "frame"
      ]
    }
  ],
  "revised_at": "2026-10-10T04:00:00Z"
}
```

Top-level keys: `schema_version`, `id`, `title`, `subtitle`, `researched_at`, `product_scope`, `hero_node_ids`, `illustration`, `sources`, `snapshots`, `nodes`, `claims`, `edges`, `places`, `processes`, `routes`, `chapters`, `gaps`. Every key is required. Arrays may be empty.

Schema 2.1 adds four required top-level keys, `number`, `category`, `summary` and `revised_at`, and one optional key, `journey`. A 2.0 bundle has none of them. Their rules are in [Added in version 2.1](#added-in-version-21).

### Other records

| Record | Fields |
| --- | --- |
| `sources[]` | `id`, `title`, `publisher`, `url`, `kind`, `retrieved_at`. `url` is an exact http(s) URL, or null for an `owner_statement` or `owner_anecdote` source (D1). |
| `snapshots[]` | `id`, `source_id`, `original_url`, `capture_method`, `retrieved_at`, `content`, `sha256`. |
| `citations[]` (inside a claim) | `source_id`, `snapshot_id`, `locator`, `quote`. |
| `claims[]` | `id`, `subject_id`, `predicate`, `value`, `statement`, `status`, `scope`, `tier`, `citations`, `premise_claim_ids`, `conflicts_with`. |
| `nodes[]` | `id`, `label`, `kind`, `category`, `chain_tier`, `claim_ids`, optional `lead_claim_ids` (2.1: up to three claims, in order), optional `hotspot` (`x`, `y` in percent of the illustration view box). |
| `journey` (2.1, optional) | `explode_title`, `overview_title`: short titles, at most 60 characters, for the two journey steps that have no single part. |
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
- `number` is the item's catalogue number, a positive integer, unique across the catalogue. It is shown as "Field note 001". `category` names the kind of object, and `summary` is one plain sentence that says what the object is and what the study found. The summary is the page's standfirst and its description, and it asserts nothing the claims do not.
- `revised_at` is the last change to the study. It is never earlier than `researched_at`.
- `lead_claim_ids` on a node are the claims an editor chose to say first about it: what the part is according to its listing, then who makes it according to a source, then the most useful sourced fact. Each lead claim is about the node or about a node upstream of it in its supply chain. Context edges (E3) are not walked.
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
| Citations | At least one exact quote, from the source that says it. | At least one exact quote, from industry-level sources. Authoring guidance: `industry_reporting`, `industry_data`, `trade_statistics` or `government_data`. The reverse is enforced: a claim whose citations all come from those kinds must be `probable` (R14). |

Statuses for `cited` claims: `documented` (independent source), `manufacturer_claim` (manufacturer or manufacturer catalogue), `inferred` (from listed premises), `anecdotal` (owner anecdote about another unit), `owner_reported` (the owner's own statement about their unit), `unknown` (an explicit gap). An unknown must say it is unknown, unverified or not established.

## Integrity rules

The gate reports each finding as `{code, path, message, severity}`. An error has severity `error` and fails the gate. A warning has severity `warning`, is listed under `warnings` in the report, and fails the gate only under `--strict` (see [Warnings](#warnings)).

### Carried over from version 1

- Identifiers match `[A-Za-z0-9][A-Za-z0-9_-]{0,127}` and are unique within their array, also ignoring letter case. Bundle `id` is the folder name (checked by `scripts/check_products.py`).
- Timestamps are ISO-8601 with a timezone, and none is later than the validation time plus one day.
- Source `kind` is from the list above. `title` and `publisher` hold a letter or digit. `url` is an exact http(s) URL with a host, no whitespace or control characters, and no credentials (R17c), or null for an `owner_statement` or `owner_anecdote` source (D1). A null URL on any other kind is a finding.
- A snapshot references an existing source, and its `original_url` equals that source's `url` exactly. The two are null together, and only for an `owner_statement` or `owner_anecdote` source (D1). Each snapshot states its `capture_method`.
- Snapshot `content` is a short excerpt: non-empty, holding a letter or digit, and at most 20,000 characters. It is not a full-page archive. `sha256` is the SHA-256 of its exact UTF-8 content.
- A citation names an existing source and a snapshot of that same source, a non-empty `locator`, and a `quote` that is an exact substring of the snapshot content. Both are compared after Unicode NFC normalisation (R17), and a quote has at least four non-whitespace characters (R17a).
- Every status except `unknown` has at least one citation.
- `manufacturer_claim` cites a `manufacturer` or `manufacturer_catalog` source. `anecdotal` cites `owner_anecdote`. `owner_reported` cites `owner_statement`.
- `documented` is not supported only by manufacturer, manufacturer catalogue, owner-anecdote or owner-statement sources.
- An `owner_unit` claim that asserts origin (its predicate, value or statement mentions origin, manufacturing, factory, assembly, plant, "made in" or "country of") and is not `unknown` cites an `owner_statement`. Company-context evidence cannot establish origin for the owner's unit.
- `inferred` claims list at least one premise. Premises exist, and the premise graph has no cycle. Each cyclic component of the premise graph is one finding (see `premise_cycle`).
- `conflicts_with` links exist and are reciprocal.
- A claim's `subject_id` is an existing node, and that node lists the claim in `claim_ids`.
- Every node has a `claim_ids` array, possibly empty, whose entries exist. Hotspot `x` and `y` are numbers from 0 to 100.
- Every edge has existing endpoints, a non-empty `claim_ids` whose entries exist, and claims whose subject is one of its endpoints.
- Place coordinates are valid: latitude from -90 to 90, longitude from -180 to 180.
- Every number is finite. NaN and infinity are rejected wherever they sit (`non_finite_number`).
- Every entity holds only the keys the contract names (R18). Only `nodes[].hotspot` and `places[].coordinate_note` are optional.
- Places, chapters and gaps reference existing nodes and claims.

### Added in version 2.0

- **R1** `schema_version` is `"2.0"`. From version 2.1 the gate accepts `"2.0"` and `"2.1"`, and no other value.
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

### Added in version 2.1

A 2.1 bundle carries `number`, `category`, `summary` and `revised_at`, and may carry `journey` and node `lead_claim_ids`. A 2.0 bundle carries none of them: the gate reports each one as `unknown_field` (R18). The rules below run only on a 2.1 bundle.

- **N1** `item_number`: `number` is a positive integer.
- **N2** `summary_length`, `summary_sentence`: `summary` is 20 to 160 characters, and is one sentence. It is one line, it ends in a full stop, a question mark or an exclamation mark, and it has no sentence break inside (a closing mark, then whitespace, then more text). A summary with no letter or digit is `text_not_meaningful`.
- **N3** `category_length`: `category` is 1 to 40 characters with a letter or digit.
- **N4** `revised_before_researched`: `revised_at` is not earlier than `researched_at`. A `revised_at` that is missing or not ISO-8601 with a timezone is `invalid_timestamp`, and one in the future is `timestamp_in_future`.
- **N5** `lead_claims_array`, `lead_claims_limit`, `lead_claims_duplicate`, `lead_claim_unknown`, `lead_claim_subject`, `lead_claim_unknown_status`: each node's `lead_claim_ids` is an array of at most three different claim ids, each naming a claim. Each claim's subject is the node, or a node upstream of it through supply edges (every edge except context edges, E3). A lead claim may not have status `unknown`.
- **N6** `hero_without_lead`: every hero node has at least one lead claim.
- **N7** `journey_shape`, `journey_title_length`: `journey`, when present, is an object that holds `explode_title` and `overview_title`, and each is 1 to 60 characters with a letter or digit. Any other key in `journey` is `unknown_field` (R18).

The lengths count Unicode code points. The rules are in `packages/validator/src/scv_validator/rules_v4.py`.

## What the gate proves

A passing gate shows that the bundle is internally consistent and that its quotes appear in the retained excerpts. It does not show that a publisher is accurate, that a quote supports its statement, or that a snapshot is authentic. A snapshot hash identifies the excerpt; it is not a signature from the publisher. Reviewers still open the sources and judge whether each statement is supported.

### Added in the integrity hardening wave

- **R14** `cited_claim_industry_only`: a claim whose citations resolve only to sources of kind `industry_reporting`, `industry_data`, `trade_statistics` or `government_data` has tier `probable`. A product or company fact cannot rest on a statistic.
- **R15a** `node_claim_subject`: every id in `nodes[].claim_ids` names a claim whose `subject_id` is that node.
- **R15b** `probable_claim_on_firm_via`: a probable claim may not be referenced by a process whose `node_id` is an actor or facility, by a route whose `node_ids` include one, or by a place whose `node_ids` include one. Chapters and gaps are narrative groupings and may mix.
- **R16a** `unknown_claim_on_line`: a claim with status `unknown` may not appear in an edge's or a route's `claim_ids`. An unknown is a gap, so it cannot draw a line.
- **R16b** `inferred_from_probable`: an `inferred` claim may not have a probable claim anywhere in its premise chain, followed transitively.
- **R17a** `quote_too_short`: a citation quote has at least four non-whitespace characters. Real short quotes such as `T-700` and `SX12` pass.
- **R17b** `text_not_meaningful`: required text (statements, values, labels, titles, locators, quotes, snapshot content, summaries, descriptions) holds at least one Unicode letter or digit. Zero-width and punctuation-only text fails.
- **R17c** `source_url`: a URL has no whitespace, no control or invisible characters, no userinfo, and a host.
- **R18** `unknown_field`: every entity holds exactly the keys the contract names. Any other key is a finding, so a misspelt key cannot silently drop data.
- **R19a** `edge_self`: an edge's `source` and `target` differ.
- **R19b** `edge_cycle`: the directed edge graph has no cycle, ignoring edges whose `relationship` ends in `_context` or `_context_only`. Each strongly connected component is reported once, with one example cycle.
- **R19c** `claim_self_conflict`: a claim does not list itself in `conflicts_with`.

Supporting checks: `non_finite_number` (every number is finite, checked with `math.isfinite`), `duplicate_id_case` (ids that differ only by case are duplicates), and `timestamp_in_future` (no `researched_at` or `retrieved_at` is later than the validation time plus one day). The validation time is the current time by default and can be fixed for tests.

## House style enforced by the merge script, not by the gate

The gate checks that a bundle is internally consistent. The merge script (`scripts/merge_findings.py`) builds the bundle from research findings and also enforces the rules below as hard assertions on the merged bundle. If any fails, it prints every violation with the file it came from and writes nothing. A bundle edited by hand can pass the gate and still fail `make data-check`, which is why the two are separate.

**Relationships (E4).** An edge's `source` is upstream and its `target` is downstream (D5). A supply relationship must be one of these, joining the kinds shown:

| `relationship` | `source` kind to `target` kind |
| --- | --- |
| `makes` | actor to component |
| `operates_site` | facility to actor (the only link a facility may have, E1; its claim statement must give a year) |
| `material_for` | material to component or material |
| `supplies` | actor to component |
| `sells` | actor to product |
| `part_of` | component to product |

Context relationships end in `_context` or `_context_only` (E3). Any other relationship is an error. A possible path is never stored (E2).

**Spelling and wording (P1).** Prose is American English. The merge refuses British spellings such as *fibre*, *aluminium*, *tyre*, *catalogue*, *colour*, *litre*, *metre*, *tonne* and *licence*. Prose must not describe the research process: no words for capturing, raw text or files, snapshots, hashes, searching, crawling or PDFs, and no first person (*I*, *we*, *our*, *my*). Quoted text is exempt.

**Catalogue fields (P1, N2 to N7 on `meta.json`).** The catalogue fields and the lead claims come from `research/<id>/meta.json`, never from a findings file. The merge refuses a meta file whose keys are not the ones it names, and it checks the same limits as N2, N3, N4, N5, N6 and N7 before it writes anything. The summary, the category and both journey titles are prose, so P1 applies to them.

**Labels (L1, C1).** A place label is `City, Country` or `Region, Country`, using the country name from the merge script's table. A place at country precision carries the bare country name. A coordinate note is one sentence ending in a full stop.

**Gaps (G1).** A gap title is a question of at most 60 characters. Its description is at most 220 characters. A gap lists its hero parts first.

**Honest prefixes (H1).** An `inferred` statement begins `An inference:`. An `unknown` statement begins `Unverified:`.

**Conflicts (K1).** The two claims of a conflict share a predicate, and each value is at most 60 characters, so the disputed values can sit side by side.

**Lines (I2).** An `unknown` or `inferred` claim supports no edge and no route.

**Chapters (E5).** A product has 6 to 8 study chapters, and each keeps the nodes and claims it lists.

**Orphans.** Every node the merge adds must be upstream of a hero part.

**Scaffolds.** A research folder with no findings is never built into a bundle. `scripts/new_product.py` writes an empty scaffold with an empty summary, and the merge refuses it until its findings exist.

**Verification (V1).** `verification.json` names the sources re-read on the last run. A source that failed the re-read must be present under the same URL, and each of its snapshots must carry an `_unverified` capture method.

**Automatic normalisation.** These are printed in the run's ledger, never silent:

- A `probable` claim gets status `industry_typical` and scope `industry_context`.
- A `manufacturer_claim` with no manufacturer source becomes `documented`. A `documented` claim supported only by manufacturer or owner sources fails.
- A route's tier is recomputed from its claims (D2), and an edge's direction is flipped when its endpoints' chain tiers say the arrow points downstream.
- A city-precision place whose evidence is only probable is lowered to country, and its coordinate note says why.
- A reference to a dropped record is removed. A reciprocal conflict link is added, and a link to a dropped claim is unlinked.

## Running the gate

```sh
make validate-data
```

This checks every `data/products/*/bundle.json` with the validator, then runs `scripts/check_products.py`, which checks folder names, the index and the illustration files. CI runs the same checks in the `data` job, followed by `make data-check`, which rebuilds the bundle and the illustration in memory and fails if the committed files differ. The pre-commit hook also runs the validator on any staged bundle.

To check one bundle by hand, from the repository root:

```sh
uv run --project packages/validator python -m scv_validator data/products/xlab-rs7/bundle.json
uv run --project packages/validator python -m scv_validator --json data/products/xlab-rs7/bundle.json
uv run --project packages/validator python -m scv_validator --strict data/products/xlab-rs7/bundle.json
```

Exit status: `0` when every bundle passes, `1` when any bundle has findings (errors, or warnings under `--strict`), `2` when a file cannot be read or is not valid UTF-8 JSON. The default output gives one line per bundle with its counts and canonical SHA-256, a count of warnings when there are any, each error on the lines after its bundle, and each warning on a `warning` line after that. With `--json`, stdout is a JSON list of `{path, ok, findings, warnings, checked_claims, checked_snapshots, bundle_sha256}`, one object per readable file. `ok` is true when there are no errors; the exit status is what `--strict` changes. A file that cannot be read is reported on stderr only.

The validator's own code is checked by `make lint-py` (ruff), `make typecheck-py` (mypy) and `make test-py` (pytest). `make test-py` also enforces a line-coverage floor of 95% on the validator package and prints the coverage of the repository scripts separately. All three run from `packages/validator`, as CI's jobs do. The gate is not part of `vite build`.

The repository scripts follow the same ruff and mypy rules, and the make targets lint and type check all of `scripts/`, including the illustration generator. Ruff does not find the validator's configuration from outside its folder, so `make lint-py` passes `--config`. The illustration generator is the one file exempt from the line-length and ambiguous-name rules, and its helpers are not annotated; mypy still checks its bodies. Tests for every script are in `packages/validator/tests/`.

## Catalogue

The catalogue is the list of items. Three files describe it.

- **`data/products/index.json`** lists every item: `id`, `title` and `subtitle`, and each of `number`, `category`, `summary`, `researched_at` and `revised_at` that the bundle holds. The merge script writes it. Each row repeats its bundle's values exactly, and `scripts/check_products.py` fails when a row differs.
- **Catalogue numbers.** `scripts/check_products.py` fails when two bundles share a `number`, or when a `number` is not a positive integer.
- **`apps/web/public/products/catalog.json`** is written by `scripts/sync_products.py` beside the copied bundles. It is generated, git-ignored and never committed. Each entry holds the index fields, `schema_version`, `counts`, `hero_labels` and `illustration_path`. The entries are ordered by `number`, then by `id`.

The counts are derived from the bundle:

| Count | What it counts |
| --- | --- |
| `parts` | The distinct nodes that have an illustration part. A node with two parts, such as a front and a rear wheel, counts once. |
| `sources` | The sources. |
| `cited` | The claims with tier `cited`. |
| `probable` | The claims with tier `probable`. |
| `open_questions` | The gaps. |
| `places` | The places. |

`hero_labels` are the labels of the hero nodes, in `hero_node_ids` order. `illustration_path` is the product id, a slash, and the illustration file name.

## Versioning policy

- A bundle's `schema_version` names the contract it follows. The gate, the merge script and the app accept every version they know, which today is 2.0 and 2.1. The merge writes the newest version it knows.
- A **minor** version (2.1, 2.2 and so on) is additive. It may add an optional field or a rule, with its own finding codes, and it never removes a field or changes what an existing field means. Older bundles keep passing the gate unchanged when they carry none of the new fields. A change to a minor version comes with its rules, their tests, the appendix rows, the TypeScript schema and the fixtures, in one change.
- A **major** version (3.0 and so on) changes or removes a field, or changes what a rule means. It needs a migration script under `scripts/` that turns each bundle of the old major into the new one, and an architecture decision record in `docs/DECISIONS.md` that says why. The old major is still readable until every bundle has been migrated.

## Decisions in version 2.0

- **D1** Null URLs. `sources[].url` and `snapshots[].original_url` may be null only for `owner_statement` and `owner_anecdote` sources. When both are present they must match.
- **D2** One tier rule. A route or edge is `cited` only if every supporting claim is `cited`. Any probable claim makes it `probable`.
- **D3** An edge with any probable claim may not join an actor or facility (R10).
- **D4** A node may have several illustration parts. `group_id` stays unique.
- **D5** Edge direction. `source` is upstream and `target` is downstream.
- **D6** The gate runs in CI and through `make validate-data`. It is not part of `vite build`.

### Chain decisions (E1 to E3)

These decide how the study draws the supply chain. The merge script enforces them; see [house style](#house-style-enforced-by-the-merge-script-not-by-the-gate).

- **E1** Candidate sites. When a source says a company operates plants, but no source says which plant made a part, each plant links to its company with `operates_site` (facility to actor, dated in the claim statement), and the company links to the part with `makes`. Plants then appear upstream of the part as sites the maker operates, with a note that which one made it is not established. A plant is never linked directly to a product or part unless a source says so about this product.
- **E2** Three kinds of line. A `cited` line is a supply link a source ties to this product or these companies. A `probable` line is industry-level. A possible path is derived in the app only and is never stored in the bundle, so no edge in the bundle may name one.
- **E3** Context is not supply. An edge whose relationship ends in `_context` or `_context_only` describes context, such as a customs record about the same company but not this bike. It is never drawn and never walked as part of a chain.

## Decisions in version 2.1

- **D7** `research/<id>/meta.json` is the only source of the catalogue fields and of the lead claims. A finding never sets them, so each editorial choice has one file and one reason.
- **D8** `revised_at` is taken from `meta.json` when it is given, and from the latest snapshot otherwise. It is never earlier than `researched_at`, so the merge output stays a pure function of its inputs.

## Warnings

A warning does not fail the gate. The CLI prints it under the file's summary. `--strict` makes any warning fail the run, so CI can require none without changing the default.

- `snapshot_unverified_capture`: a snapshot's `capture_method` ends in `_unverified`. The excerpt was extracted, but its source could not be re-read to confirm the quote. The claims that cite it must say so in their statements, as the bundle's `as extracted on ... the page could not be re-read to confirm` wording does. `research/xlab-rs7/verification.json` records which sources were re-read and which were not.

## Appendix: finding codes

Each error has `severity` `error`. Warnings have `severity` `warning` and are marked below. The table lists each `code` the gate can report, with a one-line meaning. A test keeps this table equal to the codes the code emits, for errors and warnings alike.

| Code | Meaning |
| --- | --- |
| `bundle_type` | The bundle is not a JSON object. |
| `non_json_value` | The bundle holds a value that cannot be written as canonical JSON, such as NaN or a lone surrogate. |
| `non_finite_number` | A number is NaN or infinite, wherever it sits in the bundle. |
| `invalid_id` | An id contains characters outside letters, digits, `_` and `-`, is too long, or looks like a path. |
| `entity_type` | An entry in a collection is not an object. |
| `duplicate_id` | Two entries in one collection share an id. |
| `duplicate_id_case` | Two entries in one collection have ids that differ only by letter case. |
| `required_array` | A top-level collection is missing or not an array. |
| `required_string` | A required top-level text field is missing, empty or has no letter or digit. |
| `invalid_timestamp` | A timestamp is not ISO-8601 with a timezone. |
| `timestamp_in_future` | A `researched_at`, `revised_at` or `retrieved_at` is later than the validation time plus one day. |
| `missing_reference` | A reference names an id that does not exist, or is not a string. |
| `reference_array` | A field that must hold a list of references does not. |
| `source_title` | A source title is missing, empty or has no letter or digit. |
| `source_publisher` | A source publisher is missing, empty or has no letter or digit. |
| `source_kind` | A source kind is not in the contract list. |
| `source_url` | A source URL is not an exact http(s) URL with a host and no whitespace, control characters or credentials (R17c). It is null or missing on a kind other than `owner_statement` or `owner_anecdote` (D1). |
| `snapshot_source` | A snapshot's `source_id` does not name an existing source. |
| `snapshot_url_mismatch` | A snapshot's `original_url` is missing or differs from its source's `url` (D1). |
| `snapshot_url_null` | A snapshot's `original_url` is null but its source is not `owner_statement` or `owner_anecdote` (D1). |
| `capture_method` | A snapshot's `capture_method` is missing, empty or has no letter or digit. |
| `snapshot_content` | A snapshot's content is empty or not a string, or is not valid UTF-8. |
| `snapshot_too_large` | A snapshot's content is longer than 20,000 characters. |
| `snapshot_hash_mismatch` | A snapshot's `sha256` is not the SHA-256 of its exact content. |
| `citation_type` | A citation is not an object. |
| `citation_source` | A citation's `source_id` does not name an existing source. |
| `citation_snapshot` | A citation's `snapshot_id` does not name an existing snapshot. |
| `citation_linkage` | A citation's snapshot belongs to a different source. |
| `citation_locator` | A citation's locator is missing, empty or has no letter or digit. |
| `text_not_meaningful` | A required text field holds no Unicode letter or digit, such as zero-width or punctuation-only text (R17b). |
| `citation_quote` | A citation's quote is missing or empty. |
| `quote_too_short` | A citation quote has fewer than four non-whitespace characters (R17a). |
| `quote_mismatch` | A citation's quote is not an exact substring of its snapshot, both after NFC normalisation. |
| `manufacturer_status_source` | A `manufacturer_claim` cites no `manufacturer` or `manufacturer_catalog` source. |
| `anecdote_status_source` | An `anecdotal` claim cites no `owner_anecdote` source. |
| `owner_status_source` | An `owner_reported` claim cites no `owner_statement` source. |
| `evidence_laundering` | A `documented` claim is supported only by manufacturer or owner sources. |
| `claim_field` | A claim's predicate, value or statement is missing or empty. |
| `claim_status` | A claim's status is not in the contract list. |
| `claim_scope` | A claim's scope is not in the contract list. |
| `citations_array` | A claim's `citations` is not an array. |
| `claim_without_citation` | A sourced claim has no citation. |
| `unknown_certainty` | An `unknown` claim does not say the fact is unknown, unverified or missing. |
| `owner_origin_scope` | An `owner_unit` claim asserts origin without an `owner_statement` citation. |
| `premises_array` | A claim's `premise_claim_ids` is not an array. |
| `inference_without_premises` | An `inferred` claim names no premise. |
| `inferred_from_probable` | An inferred claim has a probable claim anywhere in its premise chain (R16b). |
| `premise_cycle` | A strongly connected component of the premise graph contains a cycle. One finding per component, with one example cycle, pointing at its earliest claim. |
| `edge_cycle` | The supply edge graph, ignoring context edges, has a cycle. One finding per component (R19b). |
| `conflicts_array` | A claim's `conflicts_with` is not an array. |
| `conflict_not_reciprocal` | A conflict link is not matched by the claim it names. |
| `claim_self_conflict` | A claim lists itself in `conflicts_with` (R19c). |
| `claim_subject` | A claim's `subject_id` does not name an existing node. |
| `claim_not_attached` | The subject node does not list the claim in its `claim_ids`. |
| `node_claim_subject` | A node lists a claim whose `subject_id` is a different node (R15a). |
| `node_claims` | A node's `claim_ids` is missing or not an array. |
| `missing_claim` | A node's `claim_ids` names a claim that does not exist. |
| `hotspot` | A hotspot's `x` or `y` is not a number from 0 to 100. |
| `edge_node` | An edge endpoint does not name an existing node, or an edge's `source` and `target` are the same node (R19a). |
| `edge_self` | An edge's source and target are the same node (R19a). |
| `edge_claims` | An edge has no supporting claim. |
| `unknown_claim_on_line` | An unknown claim supports an edge or a route (R16a). |
| `edge_claim_subject` | An edge's claim has a subject that is not one of the edge's endpoints. |
| `place_coordinate` | A place's `lat` or `lon` is not a finite, valid coordinate. |
| `schema_version_mismatch` | `schema_version` is not `"2.0"` or `"2.1"` (R1). |
| `unknown_field` | An entity holds a key the contract does not name in its schema version (R18). |
| `claim_tier` | A claim's `tier` is not `cited` or `probable` (R2). |
| `tier_status_mismatch` | `tier`, `status` and `scope` do not agree on `probable` (R2). |
| `cited_claim_industry_only` | Every citation of a claim is an industry or statistics source, so the claim must be tier `probable` (R14). |
| `probable_claim_on_firm` | A probable claim's subject is an actor or facility (R3). |
| `probable_claim_on_firm_via` | A probable claim is referenced by a process, route or place that involves an actor or facility (R15b). |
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
| `illustration_asset` | `illustration.asset` is not a bare file name of letters, digits, `.`, `_` and `-` (R9). |
| `illustration_view_box` | `view_box` is not two positive, finite numbers (R9). |
| `illustration_parts` | `illustration.parts` is not an array (R9). |
| `illustration_part` | An illustration part is not an object (R9). |
| `illustration_group_id` | A part's `group_id` is not a valid SVG id (R9). |
| `illustration_group_duplicate` | A `group_id` is used by more than one part (R9, D4). |
| `illustration_part_node` | A part's `node_id` does not name a product or component (R9). |
| `illustration_explode` | A part's `explode` lacks finite numeric `dx` and `dy` (R9). |
| `probable_edge_to_firm` | An edge with any probable claim joins an actor or facility (R10, D3). |
| `place_orphan` | A place lists no existing node in `node_ids` (R11). |
| `hero_without_part` | A hero node has no illustration part, although parts are listed (R12). |
| `probable_place_precision` | A place reached only by probable claims has a precision other than `country` or `region` (R13). |
| `snapshot_unverified_capture` | Warning. A snapshot's `capture_method` ends in `_unverified`: its source could not be re-read to confirm the quote. Not an error; fails only under `--strict`. |
| `item_number` | `number` is missing or not a positive integer (N1). |
| `summary_length` | `summary` is missing or not 20 to 160 characters (N2). |
| `summary_sentence` | `summary` is not exactly one sentence (N2). |
| `category_length` | `category` is missing, empty or longer than 40 characters (N3). |
| `revised_before_researched` | `revised_at` is earlier than `researched_at` (N4). |
| `lead_claims_array` | A node's `lead_claim_ids` is not an array of claim ids (N5). |
| `lead_claims_limit` | A node has more than three lead claims (N5). |
| `lead_claims_duplicate` | A node's lead claims repeat a claim (N5). |
| `lead_claim_unknown` | A lead claim names no claim in the bundle (N5). |
| `lead_claim_subject` | A lead claim is about a node that is neither the node nor upstream of it (N5). |
| `lead_claim_unknown_status` | A lead claim has status `unknown` (N5). |
| `hero_without_lead` | A hero node has no lead claim (N6). |
| `journey_shape` | `journey` is not an object with `explode_title` and `overview_title` (N7). |
| `journey_title_length` | A journey title is empty, not text, or longer than 60 characters (N7). |
