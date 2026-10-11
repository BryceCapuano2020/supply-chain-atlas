# The catalog standard

This is the standard for an item of the Supply Chain Atlas. It is written for a contributor or a research agent who is about to add an item or change one. The rules that the code enforces are in [CONTRACT.md](CONTRACT.md), and the steps for adding an item are in [CONTRIBUTING.md](CONTRIBUTING.md#adding-a-study). This document says what a study is, what each mark may claim, how the words are chosen, and when an item is good enough to publish.

## What an item is

An item is an **object study**: one everyday object, its published build or model, and where its parts and materials come from, traced through the sources that name them. Each item has one catalog number, one research folder under `research/<id>/`, one bundle under `data/products/<id>/`, one illustration, and one page at `items/<id>/`.

An item says what the sources say, and what no source could establish. It is not a review, a ranking, a buying guide or an opinion about the object's quality, and it does not advise anyone. Nothing in an item may say that a company behaves well or badly unless a named source says so, and then only in that source's words.

The first item is the X-LAB RS7 road bicycle (Field note 001). The study follows the published build that the owner bought. It does not inspect any unit. Its scope is written in the bundle's `product_scope`, and the scope is repeated on the page, so a reader can see what was and was not checked.

## Catalog fields

Each item carries the fields below. Who writes each one matters: `meta.json` is written by hand, and no script or agent chooses a catalog number.

| Field | Where it lives | Rule |
| --- | --- | --- |
| `number` | `research/<id>/meta.json` | A positive integer, unique across the catalog. A person assigns it. `make new-product` takes it as an argument, and nothing picks one for you. Shown as "Field note 001". |
| `category` | `meta.json` | The kind of object, 1 to 40 characters with a letter or digit, for example "Road bicycle". |
| `summary` | `meta.json` | One sentence, 20 to 160 characters, that ends in a full stop, with no sentence break inside. It says what the object is and what the study found. It is the standfirst on the page and the meta description, so it asserts nothing the claims do not. |
| `revised_at` | `meta.json`, or the latest snapshot | The last change to the study, an ISO timestamp with a timezone, never earlier than `researched_at`. |
| `journey` | `meta.json` | Two short titles, `explode_title` and `overview_title`, for the journey steps that have no single part. Each is at most 60 characters. |
| `lead_claim_ids` | `meta.json`, per node | Up to three claims, in order, chosen as the first things to say about the node (see below). Every hero part needs at least one. |
| `summary_facts` | `meta.json`, optional | The one count of candidate sites the summary may state, as `{"candidate_sites": {"part": "<node id>", "count": N}}`. The part must be a traced part. The merge counts that part's candidate sites from the bundle it builds (the same count the page shows) and refuses the study when the count differs, or when the summary states a count of sites that is not `N` (N8). Written by hand, checked by the merge, and never written into the bundle. |
| `subtitle`, `product_scope` | `research/<id>/base.json` | The item's own wording. The subtitle is short. The scope says what was checked and what was not. |

The merge script writes these into the bundle and into `data/products/index.json`. The merge refuses a `meta.json` whose keys it does not name, and it checks the limits above before it writes anything.

### Choosing the lead claims

Lead claims are the claims an editor chooses to say first about a node. For a hero part they are, in this order where the sources allow:

1. what the part is, according to its listing or the maker's own page;
2. who makes it, according to a named source;
3. the most useful sourced fact about it.

Do not lead with background, such as a company's subsidiary, its founding date or its head office. If no source names the maker, the lead says so, and no maker is invented. Each lead claim is about the node itself or about a node upstream of it in the chain. A lead claim may not have the status `unknown`, because an open question is not a lead. Context edges are not walked (CONTRACT.md, E3). Choose claims that a reader can check from their quote. Prefer a cited claim to a probable one, and use a probable claim as a lead only when the node has no cited claim to say instead.

### Writing the summary

The summary is the one line a reader sees before anything else, so write it last, from the claims. Name the object, say the one or two findings that the study can support, and count nothing that is not in the bundle. A count of candidate sites in the summary uses the same number and the same words as the page's sentence for that part (for example "five sites are on record" for "Five Shimano sites are on record"), and `summary_facts` names the part so the merge can check the number against the bundle. Any other number of sites in the summary is refused. Do not claim that a part is good, rare, new or unusual unless a source says it. The first item's summary follows that pattern: the object, one finding (five candidate sites on record for one derailleur's maker), and the question no source answers (which factory made the frame). Each part of it is a claim the bundle holds.

## The four marks

A study draws four marks. The legend on each study and on the catalog front page says what each one means, in words, and no mark is told apart by colour or by dash alone. The wording below is the wording the app uses.

**Cited** (solid orange line). "A source says this about this product." A cited line joins two places or two companies that a named source ties together for this object. Its tier is `cited` only when every claim behind it is cited.

- May draw: a supply link that a manufacturer, retailer or regulatory record names for this object, such as "the listing names this company as the maker of this fork".
- May draw: a route, only when a route claim names both of its endpoints and carries its own quote.
- May not draw: a link that comes from a general industry pattern, a company's own plant for a part unless a source says so about this object, or a context record about the same company that does not concern this object (E3, a customs record or a company profile with a `_context` relationship).

**Probable** (dashed ink line, labelled in words as probable: typical for the industry, not confirmed for this product). Industry-level, and never confirmed for the object.

- May draw: a material or process that is typical for this kind of object, from trade or industry data, such as "carbon fiber is a common frame material for road bicycles".
- May not draw: any named company, plant, port or other actor as the subject (R3, R10, R15). May not place a probable claim at a city or site when only probable claims reach it (R13), so the place stays at country or region. May not state that this object, or any unit of it, has the property.

**Company site** (hollow ring, not a line). "A site the maker operates; not confirmed for this part." A source says that a company operates a plant. No source says that the plant made this part.

- May draw: a ring at a located plant, dated in its claim statement, that is linked to its company by `operates_site` (E1).
- May not draw: a line from the plant to a part or to this object, unless a source says so about this object.
- **Company address** (a small grey square, not a line). "The maker's own address. It is not a site." It is drawn only while the maker is part of the step on screen. On any other step the same place is a quiet dot, so no step names a company that it does not trace. A place a source gives as company context (its role ends in `_context`, such as the Shenzhen location of the item's maker from a government profile) is a context place, a quiet dot, and never a square.

**Possible path** (faint dotted hairline). "Not a recorded shipment; drawn to show distance." It is derived in the app from each located upstream place to the place of purchase, so a reader can see how far the parts could have travelled.

- It is never stored in a bundle, and no edge may name one (E2).
- It has no arrowhead and no animation, because it records nothing that happened.

## Evidence in each statement

Every line on a study is backed by a claim, and every claim by a quote from a named source (see [ARCHITECTURE.md](ARCHITECTURE.md#evidence-and-the-claim-card)).

- **The statement says no more than the quote.** The gate checks that the quote is in the excerpt. It does not check that the statement follows from it, so read both.
- **Attribute what a party says.** Write "The listing names", "The maker says" or "The owner's statement says" when the source is a party speaking about itself. Do not turn an advertisement into a fact about the object.
- **Scope is part of the claim.** A published build is not a unit. Only an inspection or a serial-number trace says what a single unit contains, and the study has neither unless the scope says so.
- **Unknown is a statement.** An `unknown` claim begins "Unverified:" (H1) and says the fact is unknown, unverified or not established. It supports no line.
- **An inference is a statement.** An `inferred` claim begins "An inference:" and names its premises.
- **A brand is not a maker.** A listing that names a brand, with no source that names who makes the part, is said in those words: "Branta is named on the listing. No source says who makes this part." The Maker column of the parts table reads "Branta (brand named on the listing)". A brand becomes a maker only when a source says that company makes the part (a `makes` link), and the claim cites that source.
- **No leaps.** A source is read for what it says, and no more. Do not map a headquarters to a factory, a port of loading to the country of manufacture, a company's list of plants to one part, or an own-brand part to an undisclosed maker. Do not draw a route unless a source names both of its ends. Where a company has several plants and no source says which made the part, name the company, list its plants as candidate sites, and say which one is not established.
- **Unverified captures are said so.** When a source could not be re-read, each claim that cites it says so in its statement, in the words the bundle uses for that case (CONTRACT.md, warnings).

## House style

These are enforced by the merge script (P1, G1, L1, C1, K1). Keep to them when you write a statement, a gap, a summary or a label.

- **American English.** The merge refuses British spellings such as *fibre*, *aluminium*, *tyre*, *catalogue*, *colour*, *litre*, *metre*, *tonne* and *licence*. Quoted text is exempt, so a quote may keep the source's spelling.
- **No research-process words in prose.** Do not write about capturing, raw text or files, snapshots, hashes, searching, crawling or PDFs, and do not use "I", "we", "our" or "my". Say what the source says, not how the study found it.
- **Statement length.** Most statements are one sentence. In the first item, the median statement is about 160 characters, and the longest is about 300. The merge lists every statement over 200 characters, so it can be reviewed. Split a long statement rather than join two claims.
- **Gaps are questions.** A gap title is a question of at most 60 characters, such as "Which factory built this frame?". Its description is at most 220 characters, and it lists its hero parts first. The page shows each gap as an open question, so it is written as one.
- **Places.** A place label is "City, Country" or "Region, Country", with the country name from `packages/validator/src/scv_validator/iso3166.json`, the full ISO 3166-1 table that the merge and the gate both read. A country-precision place carries the bare country name. A coordinate note is one sentence that ends in a full stop.
- **Conflicts.** Two claims that disagree share a subject and a predicate, and each value is at most 80 characters, so the two values sit side by side on the page.
- **Titles and labels are navigation.** Factual copy comes from the claim statements, not from titles.

## The illustration

The illustration is a flat, exploded drawing of the object in one SVG file, `data/products/<id>/illustration.svg`, and its bundle records its view box and its parts. The standard for the file is [ILLUSTRATIONS.md](ILLUSTRATIONS.md), and the checker enforces it. This section says what the drawing may show.

- **View.** One flat view, side or three-quarter, of the assembled object, centred in the view box, with the exploded parts moved outward from it. The first item uses a 1400 by 800 view box.
- **Palette.** Take the colours from the design tokens in `apps/web/src/styles/tokens.css`: ink (`#24221e`) for outlines, line (`#dcd6cb`) for filled surfaces, paper (`#f4f0e8`) for the ground, and the accent (`#b64f2c`) for the object's main structure, such as the first item's frame tubes. Fine detail is grey. The first item's generator uses `#77736b` for that, which is not a token, so a new drawing should use the muted token (`#67635b`) instead. Do not introduce other colours.
- **Stroke weights.** Three weights only, so the drawing reads as one hand: a hairline for detail, a mid weight for outlines and a heavy weight for the main silhouette. Tubes and bars are strokes sized to their real diameter, not outlines.
- **Groups.** Each part is one `<g>` with a unique `id` that starts with `part-`, for example `part-frame`. Put `data-node-id` on the group with the node it shows. A node may have several parts (a front and a rear wheel), and each part has its own `group_id`. A group that is not a part, such as the ground, has no `part-` prefix and no `data-node-id`.
- **Explode offsets.** Each part's `explode` is the offset, in view-box units, that it moves when the reader explodes the object. The checker proposes it from the drawing's geometry, so that parts move radially from the centre and stay inside the view box (see [ILLUSTRATIONS.md](ILLUSTRATIONS.md#hotspots-and-explode-offsets)). The first item's offsets come from its own generator, which places the wheels sideways and the chain down and back.
- **Hotspots.** A node's `hotspot` is its position on the drawing, as a percentage of the view box, so that a label can point at it.
- **What the file may contain.** No `script`, no `foreignObject`, no event-handler attributes and no `href` that points outside the file. The page's sanitiser also removes `<title>`, `<desc>`, `<style>` and any `xml:base`, and it rewrites ids with a prefix, so do not rely on them.
- **Generation.** The first item's drawing is written by its own script, `scripts/illustrations/xlab_rs7.py`, which has a `--check` mode. Any other drawing is drawn by hand from `scripts/illustrations/template.svg`, and it must pass `make illustration-check ID=<id>` as well as `make validate-data`.

## The quality bar

An item is published when all of the following hold. The gate checks the mechanical parts. A reviewer checks the rest against the sources.

1. `make new-product` scaffolded the folder, and `meta.json` has a number, a category, a summary that is one sentence, and lead claims for every hero part.
2. Every source is captured, or its failed re-read is recorded in `verification.json`, and every claim whose source was not re-read says so in its statement.
3. Every quote is an exact substring of its excerpt, and the excerpt matches its capture when the capture is at hand (`python3 scripts/merge_findings.py --product <id> --require-raw`).
4. Every `cited` claim names the source and locator that say it, and nothing broader.
5. No `probable` claim is pinned on a named company, plant, port or actor, and no probable place is finer than its precision allows.
6. Each hero part has a located maker or an open question that says none is named. Each unlocated place is a gap, not a line.
7. Every claim that a reader can see is in the house style above, and every gap is a question.
8. `make data-check` and `make validate-data` pass, and `make validate-data VALIDATOR_FLAGS=--strict` reports no warning. A warning that cannot be cleared is acknowledged in the study's `verification.json` with its reason, and the owner's decision to publish with it is written into the study's changelog. The first item has no warning now, after its unverified sources were re-read.
9. The item page renders at 1440 by 900 and at 390 wide, the keyboard reaches every control, and the share image is made (`SCV_SHARE_IMAGES=1 make build`) and reads well at its size.
10. `make ci` passes, and CI's `ci-ok` is green on the pull request.

A study that fails any of these is not published. An exception is the owner's decision, and it is written into the item's own changelog and the site's `CHANGELOG.md` when it is made.
