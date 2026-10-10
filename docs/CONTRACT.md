# MVP contract — version 1

This project is a local-first, buildless web app with a Python stdlib server. `frontend/` is served by `python3 -m backend.server` on 127.0.0.1:8080. Public routes expose published bundles only; admin routes require `Authorization: Bearer $SCV_ADMIN_TOKEN`. No default admin credential, no public writes, no browser-side secrets. Source linkage is mechanically checked; the gate does not establish that a publisher's assertion is true.

## Product bundle

Canonical seed: `data/products/xlab-rs7.json`. Schema conventions:

```json
{
  "schema_version": "1.0",
  "id": "xlab-rs7",
  "title": "X-LAB RS7",
  "subtitle": "Mechanical · Sports Basement Presidio",
  "researched_at": "2026-10-10T03:00:00Z",
  "product_scope": "Published retailer build; individual parts not inspected",
  "sources": [{"id":"sb","title":"RS7","publisher":"Sports Basement","url":"https://www.sportsbasement.com/products/rs7","kind":"retailer","retrieved_at":"2026-10-10T03:00:00Z"}],
  "snapshots": [{"id":"sb-excerpt","source_id":"sb","original_url":"https://www.sportsbasement.com/products/rs7","capture_method":"web_extraction","retrieved_at":"2026-10-10T03:00:00Z","content":"Exact excerpt retained from source","sha256":"sha256 of UTF-8 content"}],
  "nodes": [{"id":"frame","label":"Frame","kind":"component","category":"frameset","claim_ids":["frame-spec"],"hotspot":{"x":48,"y":47}}],
  "claims": [{"id":"frame-spec","subject_id":"frame","predicate":"material","value":"Toray T-700 carbon","statement":"Sports Basement lists a Toray T-700 carbon frame.","status":"documented","scope":"published_build","citations":[{"source_id":"sb","snapshot_id":"sb-excerpt","locator":"Components table → Frame row","quote":"Exact excerpt retained from source"}],"premise_claim_ids":[],"conflicts_with":[]}],
  "edges": [{"id":"frame-bike","source":"frame","target":"bike","relationship":"listed_component","claim_ids":["frame-spec"]}],
  "places": [{"id":"presidio","label":"Sports Basement Presidio","lat":37.804,"lon":-122.465,"precision":"city","role":"retail","claim_ids":["purchase"],"node_ids":["bike"]}],
  "chapters": [{"id":"carbon","title":"A frame takes shape","node_ids":["frame","fork"],"claim_ids":["frame-spec"]}],
  "gaps": [{"id":"frame-plant","title":"Exact frame factory","description":"No source assigns this bicycle to a frame plant.","node_ids":["frame"]}]
}
```

The example timestamp/coordinate above is illustrative; seed authors must use actual capture timestamps and map city-level context honestly. Nodes always include `claim_ids`, even if empty for an illustrative unknown node. Hotspots use percentages of the schematic bike canvas. Labels/titles are navigation; factual UI copy comes from `claims[].statement`.

Statuses: `documented`, `manufacturer_claim`, `inferred`, `anecdotal`, `owner_reported`, `unknown`. Scopes: `published_build`, `company_context`, `owner_unit`, `other_units`. Source kinds: `manufacturer`, `retailer`, `government`, `reportage`, `regulatory_mirror`, `owner_anecdote`, `owner_statement`, `contractor`, `industry_reporting`, `manufacturer_catalog`.

All sourced claims require citations with source_id + snapshot_id + locator + quote. Quotes must match retained content byte-for-byte (substring), and snapshots must match SHA-256. Inferences require valid premises and citations; all inference chains are acyclic. Unknowns must not claim certainty. Owner-reported claims cite a conversation snapshot and must be presented as owner evidence. A known factory cannot be promoted into owner-unit origin via company-context evidence. Manufacturer and owner-anecdote sources cannot be laundered into independent verification. Reciprocal conflict linkage is required.

Snapshots are captured short excerpts (not full-page archives). They preserve the inspected evidence and URL, with explicit capture method; neither human extraction nor this gate independently verifies the live publisher. Quote/locator bindings must survive draft → review → published API → evidence drawer → download without rewriting. Evidence inspector exposes source, exact quote, locator, retrieval timestamp, snapshot ID/hash, evidence scope/status and inference premises.

`sources[].retrieved_at` records the source record's research retrieval; each snapshot records its own capture event. Multiple captures of one URL may have different timestamps. Show the exact snapshot timestamp in the evidence inspector rather than replacing it with the source date. Optional later direct-HTTP captures are a separate audit record; they do not retroactively authenticate earlier excerpts.

Every edge has nonempty `claim_ids`, and those claims concern one of its endpoint nodes. This prevents unrelated claims from decorating an arbitrary edge but cannot prove relationship entailment. Relationship prose still needs review against its citations. A canonical bundle hash identifies parsed content; the API integrity response also exposes `raw_sha256`, the hash of exact published UTF-8 JSON response bytes.

## API

- GET `/api/health` → `{status:"ok"}`
- GET `/api/products` → `[{id,title,subtitle}]`
- GET `/api/products/{id}` → published bundle JSON unchanged
- GET `/api/products/{id}/integrity` → `{ok, findings, checked_claims, checked_snapshots, bundle_sha256}`
- GET `/api/admin/drafts` → draft summaries (auth)
- POST `/api/admin/drafts` → body bundle, validates, stores private draft, returns `{id,integrity}` (auth)
- GET `/api/admin/drafts/{id}` → bundle (auth)
- POST `/api/admin/drafts/{id}/publish` → revalidate, save published bundle exactly, return `{id,integrity}` (auth)
- GET `/api/admin/health` → `{authenticated:true}` (auth)

Malformed/failed bundle → 422 with `{error,findings}`; auth failure → 401; absent resource → 404. Integrity findings use `{code,path,message,severity:"error"}`. Both CLI and server use `backend.integrity.validate_bundle(bundle)` returning report above. CLI `python3 -m backend.integrity data/products/xlab-rs7.json` exits nonzero on rejection. `backend` owns integrity, server, and private storage. `data` agent owns seed/capture docs. `frontend` agent owns frontend files only. Parent owns README/workflow integration and browser verification. No hosting or external deployment in this MVP.
