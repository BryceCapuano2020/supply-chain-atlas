# RS7 seed evidence

The seed studies the **published Sports Basement mechanical RS7 build**, with X-LAB's own specifications and a 2026 Japan-market catalog as cross-checks. It is not a serial-number trace. No part of the owner's bike has been inspected. The owner's statement is kept verbatim in the `owner-text` snapshot.

Canonical bundle: `data/products/xlab-rs7/bundle.json`. Illustration: `data/products/xlab-rs7/illustration.svg`.

## What the bundle holds

| Item | Count |
|---|---|
| Claims | 110: cited 78, probable 32 |
| Sources | 45 |
| Snapshots | 137, every one cited by a claim |
| Nodes | 50: component 16, material 14, facility 11, actor 8, product 1 |
| Edges | 61: 52 cited, 9 probable (a line is probable if any claim on it is probable) |
| Places | 19: city 13, region 1, district 1, country 4 |
| Process steps | 16 |
| Routes | 0 |
| Gaps | 23 |
| Chapters | 8 |
| Catalog number | 1 ("Field note 001") |
| Hero parts | 4: frame, rear derailleur, wheelset, tires |
| Lead claims | 15: three for each of the five nodes named in the next section |
| Illustrated parts | 16 distinct nodes, 20 parts in the illustration |

The bundle is schema 2.2. Its counts for the catalogue (`catalog.json`) are the table above: parts 16, sources 45, cited 78, probable 32, open questions 23, places 19. The statements split into those about the object (cited 32, probable 32) and context statements (cited 46, probable 0). The split changes no tier; it only tells the reader which statements are about this object.

Claims by tier and what they cite:

Counted by the kind of the source that a claim's first citation names. Four claims cite two kinds; they are counted once, by the first.

- **Cited (78).** Manufacturer pages (31) and manufacturer catalogs (3, including the 2026 catalog), retailer listings (22), regulatory mirrors (11, including the FCC and customs records), reportage (7), government profiles and filings (3), and the owner's statement (1).
- **Probable (32).** Industry-level statements about a material or process: industry reporting (8), government data (5), industry data (4), government profiles (4), reportage (2), and manufacturer process pages (9, from Toray and Bridgestone). Two probable claims cite industry data first and a manufacturer page second. Every probable claim is labelled as industry-level in the app and is not confirmed for this bike.

Sources by kind: manufacturer 15, manufacturer catalog 1, retailer 4, government 4, regulatory mirror 3, reportage 5, industry reporting 6, government data 3, industry data 3, owner statement 1.

## How the bundle is built

- **Base.** `research/xlab-rs7/base.json` is the pre-merge seed. `research/xlab-rs7/findings/base-patches.json` changes it: 91 declarative operations (`set_snapshot`, `set_citation`, `set_fields`, `remove_record`, `set_top`), each with a reason. Nothing in the base file is edited by hand.
- **Catalogue fields.** `research/xlab-rs7/meta.json` holds the catalog number, the category, the summary, the revision time, the journey titles and each node's lead claims. The subtitle is set in `research/xlab-rs7/base.json`. Nothing in the findings sets these fields.
- **Findings.** `frame`, `groupset`, `wheelset` and `tires` under `research/xlab-rs7/findings/`, plus `illustration.json` for parts and hotspots. `research/xlab-rs7/chapters.json` lists the findings files in merge order and holds the eight study chapters.
- **Verification.** Before a findings snapshot is accepted, its `sha256` must match its content, and its `content` must be an exact substring of its raw capture under `research/xlab-rs7/raw/` when that folder is present. Every citation `quote` must be an exact substring of its snapshot. A failure drops the record and everything that depends on it. The final run dropped no snapshot or claim for verification; the only removals are the base patches listed in the merge log. `research/xlab-rs7/verification.json` records the re-read of each source, and rule V1 requires every snapshot of a source that failed the re-read to be marked `_unverified`.
- **Gate.** The schema 2.1 rules N1 to N7 (the catalogue fields, at most three lead claims per node, each about the node or its supply chain and attached to its chain, and a lead on every hero part) run on the bundle and on `meta.json`. The schema 2.2 registry rules and the displayed text rule run on the bundle, and `scripts/check_products.py` checks each record against the registry in `data/registry/`. `python3 -I scripts/merge_findings.py` checks rules R14 to R19, the chain rules E1 to E6, gap rule G1, wording rule P1 (American spelling and plain wording), place rules L1 and C1, status rule H1, conflict rule K1, line rule I2 and rule V1, and writes the bundle only if all pass. Rule E6 refuses a supply link (or route) whose every claim cites only snapshots marked `_unverified`; a context link may. Every new node must reach a hero part through a supply or context edge (the orphan rule). `uv run --project packages/validator python -m scv_validator data/products/xlab-rs7/bundle.json` then checks the contract. The validator also reports the unverified snapshots as warnings.
- **Reproducible.** The output is a function of the base, the patches, the findings, the chapters, the verification record and the illustration. `make data-check` rebuilds it in memory and fails if the committed bundle or index differs. The check runs in CI without the raw captures, and it gives the same result with them.

## Catalogue entry

The page's standfirst is the summary. It is one sentence, and every clause of it is supported by a claim:

> A carbon road bike sold in San Francisco: its derailleur's maker operates seven plants, and no source says which one made it or names the frame's factory.

- "Carbon road bike": the frame's listing names carbon fiber (`sb-frame`), and the category is "Road bicycle".
- "Sold in San Francisco": the owner says it was bought at Sports Basement Presidio (`owner-purchase`), and the store lists its address there (`store-address`).
- "Its derailleur's maker operates seven plants": the seven Shimano plants are named by its filings (`grp-c-filing-*`), and each is linked to the maker by `operates_site` (`grp-fac-*`). No source ties any of them to this derailleur.
- "No source says which one made it": the derailleur's own claims name the maker and no plant (`grp-c-rd-manufacturer`).
- "No source names the frame's factory": the frame-factory gap says so (`frm-gap-frame-factory`), and no claim names a frame factory.

The journey titles are "Sixteen parts, four traced in depth" (16 illustrated nodes, 4 hero parts) and "What the sources add up to".

The subtitle is "Mechanical build, sold by Sports Basement in San Francisco". The owner's statement says "mechanical build", and the store is in San Francisco. A stronger phrase, such as "mechanical shifting", needs a cited claim first, so none is used.

The lead claims are the first things the page says about each node. Each list is ordered: what the listing says the part is, then who makes it according to a source, then the most useful sourced fact.

| Node | Lead claims, in order | Why |
| --- | --- | --- |
| Owner's RS7 (`bike`) | `owner-purchase`, `sb-frame`, `store-address` | The owner's own account of what was bought and where, then the listing's XDS frame, then the store address behind "sold in San Francisco". |
| Frame | `sb-frame`, `frm-xds-process-merged`, `frm-toray-fibre-brand` | What the listing says the frame is, then XDS's statement that it controls frame manufacture (it covers XDS frames in general and says so), then the fiber grades the two listings name, neither with its plant. |
| Rear derailleur | `sb-rear_derailleur`, `grp-c-rd-manufacturer`, `grp-c-rd-material-list` | The listing's model, then the manufacturer name a retailer gives (its own text says a legal address is not a factory), then the materials a retailer's listing gives for this model. The 2016 reportage on Sakai, which names XT, XTR, Ultegra and Dura Ace and not the 105, is company context about another product line, so it stays in the dossier and is not a lead. |
| Wheelset | `sb-wheelset`, `whl-c-branta-roof`, `catalog-wheel` | The listing's wheelset, then X-LAB's statement that Branta builds wheelsets with no factory named, then the 2026 catalog's C50, which conflicts with the listing's C45. |
| Tires | `sb-tires`, `tyr-claim-catalog-tires`, `xlab-tires` | The listing's model, which names no maker. Then the 2026 catalog's Branta R332, the only maker-side naming (as a brand, not as a supplier). Then the US specification's R301, which conflicts with both. No source names the tire maker, so no lead claim does. |

No lead claim is `unknown`, and none is about a node outside its chain. The Johor "largest factory" and the Pekan Nanas claims are background, so they are not leads.

## Chain model

- **One relationship vocabulary.** Source is upstream, target is downstream.

| Relationship | Joins | Meaning |
|---|---|---|
| `makes` | maker to part | A source says this company makes this part. |
| `operates_site` | plant to maker | A plant belongs to a maker. Plants link only to their company, never to a part (E1). |
| `material_for` | material to part or material | A material goes into a part, or into another material. |
| `supplies` | supplier to part | A source names this company as the supplier of this part. |
| `sells` | retailer to product | The retailer sold the product. |
| `part_of` | part to product | The part is listed on the bike. |
| `brand_context`, `customs_context`, `regulatory_context` | any | Background only. Never drawn as supply and never walked by the chain (E3). |

- **Who makes what.** A brand named in a listing is `makes` only where a source says that company makes that part. Otherwise it is `brand_context`. For example, XDS is `makes` for the frame, because XDS describes its own in-house frame making; a listed XDS seatpost is `brand_context`. Toray is `brand_context` for the frame, and SUMC is `brand_context` for the chain: the listings name the fiber or the chain, and no source that could be read says the company supplied or made that part.
- **Plants and context.** A plant links to its company with `operates_site`. When the company reaches a part only through context, its plants are context too, so they are not drawn in that part's chain.
- **Chain tiers.** Makers of a part are chain tier 2, and Toray as the fiber maker is tier 3. Retailers have no tier.

### Chains by hero part

- **Frame.** XDS makes the frame, and its Guangming presence is a district-level lead. Two listings name Toray fiber (T-700 in the Sports Basement listing, T800 in X-LAB's US specification). That names a brand, not a supplier, so Toray is `brand_context` for the frame and is not in the chain. Its three plants (Ehime, Decatur and Spartanburg) link to Toray only, and reach the frame as context. Carbon fiber, PAN precursor and acrylonitrile are upstream materials, with industry-level figures only. Carbon fiber goes into the frame on the strength of the listings that name carbon fiber. No material has a map place, so the frame's materials step shows no location. No route is drawn.
- **Groupset (rear derailleur).** Shimano makes the RD-R7100 according to a retailer listing. Seven Shimano sites are named in its FY2022 filing and 2016 reportage, but no source ties any of them to this model. Aluminum, steel, alumina and bauxite are upstream materials. No route is drawn.
- **Wheelset.** Branta makes the C45 Base wheelset (X-LAB's Branta page). Carbon rim and stainless spoke wire are upstream materials; the spoke country figure is national stainless output, not spoke origin.
- **Tires.** No maker is named for the Branta R301 or R332. Natural rubber, SBR, butadiene, carbon black and nylon cord are upstream materials, all from car-tire or industry sources.

## Places

Every place is an approximation, not a factory gate or a shipping point. Each place carries a `coordinate_note` that says what the marker is.

- **Plants.** City or town markers from general geography, not from a source: Sakai, Shimonoseki, Singapore, Pekan Nanas (Johor), Kunshan, Tianjin, Batangas, Ehime (a region marker, prefecture level), Decatur, Moore (Spartanburg), and Guangming (a district marker).
- **Company context.** Shenzhen (XDS), Dongguan (the SUMC address as listed) and Svay Rieng (customs consignee). These are schematic.
- **Country markers.** China (stainless output), Thailand, Indonesia and Côte d'Ivoire (natural rubber output). These show national production in world figures, not this bike's origin.
- **Probable-only places** are at country precision.

## Main unknowns

The 23 gaps are the study's real content. Each names what is unknown and what evidence would settle it.

- **Frame (6).** Which factory built this frame; which Toray plant made its fiber; which fiber grade; which resin; who makes the acrylonitrile for the precursor; whether company statements describe this bike at all.
- **Groupset (5).** Which Shimano plant makes this derailleur; which aluminum alloy; how the body is formed; which parts are steel; whether the Shimano site list is current.
- **Wheelset (4).** Which wheelset this bike has (C45 or C50); who makes the hubs, spokes and rims; the rim's fiber grade and resin; how Branta builds its wheels.
- **Tires (4).** Who makes the Branta tires; the compound and casing; where this tire's rubber comes from; which process steps apply to a bicycle tire.
- **General (4).** What is on this exact bicycle; how the parts reach the bike and store; who makes the power-meter electronics; which power meter is fitted.

## What a reader should not conclude

- That this bike's frame, derailleur, wheels or tires were made at any named plant. The chain names candidate sites, and no source ties one to this unit.
- That Toray supplies this frame, or that one of its plants made it. The listings name a Toray fiber brand, which is context only.
- That the Toray grade in a listing is the grade in this frame. The listings disagree, and none is confirmed for this bike.
- That SUMC makes this chain. The Sports Basement listing names the SX12, and SUMC's company page could not be re-read.
- That the Rose Bikes listing for the RD-R7100 places the derailleur in Sakai. It names Shimano's registered address, not a plant.
- That any place is a factory gate, a port or a shipping point.
- That probable figures describe this bike. They are industry or national totals.
- That XDS Cambodia builds frames. The 2022 customs entry names XDS Bicycle (Cambodia) as consignee of bicycle parts. It does not concern this RS7 or show how any bicycle was made, so it is context only.
- That the SUMC address is where this chain was made. SUMC's listed address is not a production site.
- That Branta makes the tires or saddle. X-LAB's Branta page names wheelsets, cranksets and power meters, not tires or saddles.
- That the 1990 Johor date is when the current Johor plant opened or what it makes now. The 14 October 2022 article says the plant was set up in 1990 and reports a further factory purchase.

## Captures

Raw captures sit under `research/xlab-rs7/raw/`, which git does not track. Retrieval metadata is in `research/xlab-rs7/captures.jsonl`, which also records refused and failed attempts. Failed attempts are not cited for the page they failed on. Examples: Shimano's own company and location pages (HTTP 403), and some UNCTAD and US transport pages (HTTP 403, so no shipping statistic is cited).

### Re-check on 10 October 2026

Each source behind a base claim was captured again with `scripts/capture_source.py`. A source counts as verified only when every quote cited on it is found in the captured text. The outcome for each is recorded in `research/xlab-rs7/verification.json`:

| Source | Result | Verified | Method |
|---|---|---|---|
| `fcc` (FCC ID 2BTR6-T901 internal photos) | captured | yes | exact match, both quotes |
| `rouleur` (Rouleur, T901-B listing, `t901b`) | captured | yes | exact match |
| `customs` (Vietnam cargo list, PDF) | captured on the second attempt; the first exceeded the 60 second deadline | yes | five quotes match after whitespace normalisation, in text extracted from the PDF with pypdf |
| `frm-sznews` (Shenzhen News, 23 July 2024, `frm-sznews-guangming`) | captured | yes | exact match |
| `gov` (Guangming District government profile) | failed on both attempts: TLS handshake error (bad ecpoint) | no | not verified |
| `sumc` (SUMC index page) | failed: certificate verification failed (self-signed) | no | not verified; the certificate was not bypassed |

So the claim that cited the Shenzhen News article is backed by a capture made on 10 October 2026. The Rouleur and FCC pages now back the T901 family claims. The Vietnam list is confirmed by its quotes, though only through PDF text extraction.

### Evidence that could not be re-verified

These claims cite the two sources that could not be re-read. Their snapshots are marked `web_extraction_unverified`, and each statement says so. The bundle keeps them, and the owner decides whether they stay. The gate reports each snapshot as a warning, and `--strict` fails on it. No supply link rests on them: each is on a node or a place, not on an edge.

| Claim | Source | Snapshots | What it says |
|---|---|---|---|
| `gov-xds` | Guangming District government profile | `gov-established` | Xidesheng was established in 1995 and does bicycle R&D, manufacturing, sales and service. |
| `gov-carbon` | Guangming District government profile | `gov-carbon` | The profile names a carbon-technology subsidiary. This is company context only. |
| `sumc-maker` | SUMC index page | `sumc-maker` | The company describes itself as specializing in high-end bicycle chains. This is not a batch certificate. |
| `sumc-sx12` | SUMC index page | `sumc-model` | The SX12 appears in SUMC's product series. This supports the model link, not batch provenance. |
| `sumc-address` | SUMC index page | `sumc-city` | An address in Tangxia Town, Dongguan is listed. It is not a production site. |

The statements of these five claims end with the words "seen Oct 10, 2026; the page could not be opened again to confirm." The Vietnam customs list, the FCC mirror and the Rouleur listing were not in this group after the re-check, and their claims are unchanged.

The three SUMC statements describe text read from a third-party index copy. The legacy v1 record shows that the text came from an indexed search-result extract, and it records no address for that extract. The source keeps the company page address, because a snapshot's `original_url` must equal its source's `url`, and the source title says the page was not re-read. The SUMC edge is `brand_context` and rests only on the Sports Basement listing, so no line is drawn on the unverified SUMC claims. The owner should decide whether the three SUMC claims stay.

Earlier research had also recorded that the company's own site did not open, so the SUMC claims never had a direct capture.

The Toray capture of 3 April 2017 (`frm-cma-news-2017`, posted on toraycma.com) is the source for the Decatur and Spartanburg plant links. A second Toray CMA About Us capture (`frm-cma-about-2`) is on disk but not cited, because it contains no ownership wording.

Japanese and Chinese source text: the Shimano filing quotes (`grp-c-filing-*`), the Japan-market catalog fragment (`frm-catalog-t1100`), and the Shenzhen News and Guangming profile quotes (`frm-sznews-guangming`, `gov-*`). Each statement is an English summary of the quoted text. The Guangming profile quotes are in the unverified group above.

## Corrections from the release review

- **Unsupported negatives and companies named in gaps.** The NAL statement no longer says the process is not Toray's or XDS's. The frame-factory gap no longer names the Cambodian entity; it says no source links any site to this frame.
- **The power-meter inference.** `t901-family-inference` is removed from the cited tier. The open point is the gap "Which power meter is fitted?", which cites nothing. The FCC and Rouleur claims are unchanged.
- **Figures.** The aluminum, bauxite, steel and stainless shares now quote the table headings and units from the raw capture, and each share is calculated from the two figures shown.
- **Wording.** No probable claim names a company as its subject. Statements that said a named company's process was not its own are reworded to describe the source.
- **Excerpts.** Snapshots keep the quoted sentences and no more. Two Bridgestone car-tire steps (bead and inspection) are removed, and the BIKE magazin quotes are shortened.
- **Gate.** Rule E6 and the orphan rule are described under "How the bundle is built". Context reaches a plant, so the Toray plants stay in the bundle without entering the frame's chain.
