# RS7 seed evidence

The seed studies the **published Sports Basement mechanical RS7 build**, with X-LAB's own specifications and a 2026 Japan-market catalog as cross-checks. It is not a serial-number trace. No part of the owner's bike has been inspected. The owner's statement is kept verbatim in the `owner-text` snapshot.

Canonical bundle: `data/products/xlab-rs7/bundle.json`. Illustration: `data/products/xlab-rs7/illustration.svg`.

## What the bundle holds

| Item | Count |
|---|---|
| Claims | 103: cited 72, probable 31 |
| Stored source records | 42 (41 cited by statements) |
| Snapshots | 126 |
| Nodes | 47: component 16, material 13, facility 11, actor 6, product 1 |
| Edges | 58: 49 cited, 9 probable (a line is probable if any claim on it is probable) |
| Places | 16: city 11, region 1, district 1, country 3 |
| Process steps | 16 |
| Routes | 0 |
| Gaps | 24 |
| Chapters | 8 |
| Catalog number | 1 ("Field note 001") |
| Hero parts | 4: frame, rear derailleur, wheelset, tires |
| Lead claims | 15: three for each of the five nodes named in the next section |
| Illustrated parts | 16 distinct nodes, 20 parts in the illustration |

The bundle is schema 2.2. Claim scope is separate from tier: 26 claims concern the published build, 1 the owner's unit, 4 other units, 41 company context and 31 industry context. A cited claim is not necessarily about this bike. The app labels tier and scope independently. The bundle also records 16 process steps and 24 open questions.

Sources by kind: manufacturer 14, manufacturer catalog 1, retailer 4, government 3, regulatory mirror 2, reportage 5, industry reporting 6, government data 3, industry data 3, owner statement 1.

## How the bundle is built

- **Base.** `research/xlab-rs7/base.json` is the pre-merge seed. `research/xlab-rs7/findings/base-patches.json` changes it: 91 declarative operations (`set_snapshot`, `set_citation`, `set_fields`, `remove_record`, `set_top`), each with a reason. Nothing in the base file is edited by hand.
- **Catalogue fields.** `research/xlab-rs7/meta.json` holds the catalog number, the category, the summary, the revision time, the journey titles and each node's lead claims. The subtitle is set in `research/xlab-rs7/base.json`. Nothing in the findings sets these fields.
- **Findings.** `frame`, `groupset`, `wheelset` and `tires` under `research/xlab-rs7/findings/`, plus `illustration.json` for parts and hotspots. `research/xlab-rs7/chapters.json` lists the findings files in merge order and holds the eight study chapters.
- **Verification.** Before a findings snapshot is accepted, its `sha256` must match its content, and its `content` must be an exact substring of its raw capture under `research/xlab-rs7/raw/` when that folder is present. Every citation `quote` must be an exact substring of its snapshot. A failure drops the record and everything that depends on it. The final run dropped no snapshot or claim for verification; the only removals are the base patches listed in the merge log. `research/xlab-rs7/verification.json` records the re-read of each source, and rule V1 requires every snapshot of a source that failed the re-read to be marked `_unverified`.
- **Gate.** The schema 2.1 rules N1 to N7 (the catalogue fields, at most three lead claims per node, each about the node or its supply chain and attached to its chain, and a lead on every hero part) run on the bundle and on `meta.json`. The schema 2.2 registry rules and the displayed text rule run on the bundle, and `scripts/check_products.py` checks each record against the registry in `data/registry/`. `python3 -I scripts/merge_findings.py` checks rules R14 to R19, the chain rules E1 to E6, gap rule G1, wording rule P1 (American spelling and plain wording), place rules L1 and C1, status rule H1, conflict rule K1, line rule I2 and rule V1, and writes the bundle only if all pass. Rule E6 refuses a supply link (or route) whose every claim cites only snapshots marked `_unverified`; a context link may. Every new node must reach a hero part through a supply or context edge (the orphan rule). `uv run --project packages/validator python -m scv_validator data/products/xlab-rs7/bundle.json` then checks the contract. The validator also reports the unverified snapshots as warnings.
- **Reproducible.** The output is a function of the base, the patches, the findings, the chapters, the verification record and the illustration. `make data-check` rebuilds it in memory and fails if the committed bundle or index differs. The check runs in CI without the raw captures, and it gives the same result with them.

## Catalogue entry

The page's standfirst is the summary. It is one sentence, and every clause of it is supported by a claim:

> Shimano lists five company sites in its FY2022 record; the frame and derailleur factories remain unconfirmed.

- "Carbon road bike": the frame's listing names carbon fiber (`sb-frame`), and the category is "Road bicycle".
- "Sold in San Francisco": the owner says it was bought at Sports Basement Presidio (`owner-purchase`), and the store lists its address there (`store-address`).
- "Shimano lists five company sites": its FY2022 record names five sites (`grp-c-filing-*`), linked to Shimano by `operates_site` (`grp-fac-*`). No source ties any of them to this derailleur.
- "No source says which one made it": the derailleur's own claims name the maker and no plant (`grp-c-rd-manufacturer`).
- "No source names the frame's factory": the frame-factory gap says so (`frm-gap-frame-factory`), and no claim names a frame factory.

The journey titles are "Explore the parts behind the bike" and "Key findings". The study lists 16 illustrated components and traces four hero parts in depth.

The subtitle is "Mechanical build, sold by Sports Basement in San Francisco". The owner's statement says "mechanical build", and the store is in San Francisco. A stronger phrase, such as "mechanical shifting", needs a cited claim first, so none is used.

The lead claims are the first things the page says about each node. Each list is ordered: what the listing says the part is, then who makes it according to a source, then the most useful sourced fact.

| Node | Lead claims, in order | Why |
| --- | --- | --- |
| Owner's RS7 (`bike`) | `owner-purchase`, `sb-frame`, `store-address` | The owner's own account of what was bought and where, then the listing's XDS frame, then the store address behind "sold in San Francisco". |
| Frame | `sb-frame`, `frm-xds-process-merged`, `frm-toray-fibre-brand` | What the listing says about the frame, then XDS's company-level manufacturing context (not evidence about this unit), then the fiber grades the two listings name, neither with its plant. |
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

- **Who makes what.** A brand named in a listing is `makes` only where a source says that company makes that part. XDS's company-level statement supports a general frame-making relationship, alongside the listing's XDS frame name, but does not identify this unit's factory. Toray's fiber grade and process statements are context, not proof it supplied this frame. No SUMC maker claim remains in the bundle.
- **Plants and context.** A plant links to its company with `operates_site`. When the company reaches a part only through context, its plants are context too, so they are not drawn in that part's chain.
- **Chain tiers.** Makers of a part are chain tier 2, and Toray as the fiber maker is tier 3. Retailers have no tier.

### Chains by hero part

- **Frame.** XDS's company-level claim and the published listing support the XDS-to-frame relationship; Guangming is a district-level lead, not the factory for this unit. Two listings name Toray fiber (T-700 in the Sports Basement listing, T800 in X-LAB's US specification). That names a brand, not a supplier, so Toray is context for the frame and is not a confirmed supplier. Its three plants (Ehime, Decatur and Spartanburg) link to Toray only. Carbon fiber is named in the listings, while PAN precursor and acrylonitrile are upstream material context with industry-level figures. Generic process descriptions do not state this frame's production recipe. No material has a map place, so the frame's materials step shows no location. No route is drawn.
- **Groupset (rear derailleur).** Shimano is named for the RD-R7100 in a retailer listing. Five Shimano company sites are listed in the FY2022 record, but no source ties any of them to this model. Aluminum, steel, alumina and bauxite are upstream materials. No route is drawn.
- **Wheelset.** The RS7 listings identify a Branta C45 Base; X-LAB says Branta builds wheelsets generally, but gives no factory for this model. Carbon rim and stainless spoke wire are upstream materials; the spoke country figure is national stainless output, not spoke origin.
- **Tires.** No maker is named for the Branta R301 or R332. Natural rubber, SBR, butadiene, carbon black and nylon cord are upstream material context. Generic industry processes and statistics do not describe this tire's production recipe or material origin.

## Places

Every place is an approximation, not a factory gate or a shipping point. Each place carries a `coordinate_note` that says what the marker is.

- **Plants.** City or town markers from general geography, not from a source: Sakai, Shimonoseki, Singapore, Pekan Nanas (Johor), Kunshan, Tianjin, Batangas, Ehime (a region marker, prefecture level), Decatur, Moore (Spartanburg), and Guangming (a district marker).
- **Company context.** Shenzhen (XDS) is the retained company-context location. It is not a factory gate for this frame.
- **Country markers.** China (stainless output), Thailand, Indonesia and Côte d'Ivoire (natural rubber output). These show national production in world figures, not this bike's origin.
- **Probable-only places** are at country precision.

## Main unknowns

The 24 gaps are the study's open questions. Each names what is unknown and what evidence would settle it.

- **Frame (6).** Which factory built this frame; which Toray plant made its fiber; which fiber grade; which resin; who makes the acrylonitrile for the precursor; whether company statements describe this bike at all.
- **Groupset (5).** Which Shimano plant makes this derailleur; which aluminum alloy; how the body is formed; which parts are steel; whether the Shimano site list is current.
- **Wheelset (4).** Which wheelset this bike has (C45 or C50); who makes the hubs, spokes and rims; the rim's fiber grade and resin; how Branta builds its wheels.
- **Tires (4).** Who makes the Branta tires; the compound and casing; where this tire's rubber comes from; which process steps apply to a bicycle tire.
- **General (5).** What is on this exact bicycle; how the parts reach the bike and store; who makes the power-meter electronics; which power meter is fitted; who makes the chain.

## What a reader should not conclude

- That this bike's frame, derailleur, wheels or tires were made at any named plant. The chain names candidate sites, and no source ties one to this unit.
- That Toray supplies this frame, or that one of its plants made it. The listings name a Toray fiber brand, which is context only.
- That the Toray grade in a listing is the grade in this frame. The listings disagree, and none is confirmed for this bike.
- That the Rose Bikes listing for the RD-R7100 places the derailleur in Sakai. It names Shimano's registered address, not a plant.
- That any place is a factory gate, a port or a shipping point.
- That probable figures describe this bike. They are industry or national totals.
- That Branta makes the tires or saddle. X-LAB's Branta page names wheelsets, cranksets and power meters, not tires or saddles.
- That the 1990 Johor date is when the current Johor plant opened or what it makes now. The 14 October 2022 article says the plant was set up in 1990 and reports a further factory purchase.

## Captures

Raw captures sit under `research/xlab-rs7/raw/`, which git does not track. Retrieval metadata is in `research/xlab-rs7/captures.jsonl`, which also records refused and failed attempts. Failed attempts are not cited for the page they failed on. Examples: Shimano's own company and location pages (HTTP 403), and some UNCTAD and US transport pages (HTTP 403, so no shipping statistic is cited).

### Current capture and verification state

The committed bundle has 126 snapshots, and none is marked as an unverified capture. Verification metadata is in `research/xlab-rs7/verification.json`; raw captures, when retained locally, are under the untracked `research/xlab-rs7/raw/` directory. The 10 October 2026 research changelog records the latest source re-checks and removals.

The latest review removed the three SUMC claims, their source and snapshots, the Dongguan place and its registry entry because the cited text came from an index copy whose address was unknown. The Sports Basement listing still names the SX12; the current open question asks who makes the chain. It also removed the XDS Cambodia customs record, its source and snapshots, the Svay Rieng place and the Cambodia company node because the record concerned another company and did not describe this bike. Neither set remains as an acknowledged warning or current bundle claim.

The XDS technology claim says the company molds, cures, aligns and tests its frames in-house. It has `company_context` scope and does not identify the factory for this RS7. The bundle keeps the XDS-to-frame relationship using that company statement alongside the published listing's XDS frame name; this does not establish a factory or unit-level production record.
