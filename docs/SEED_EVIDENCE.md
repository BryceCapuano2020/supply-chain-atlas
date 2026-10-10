# RS7 seed evidence

The seed studies the **published Sports Basement mechanical RS7 build**, with X-LAB's own specifications and a 2026 Japan-market catalog as cross-checks. It is not a serial-number trace. No part of the owner's bike has been inspected. The owner's statement is kept verbatim in the `owner-text` snapshot.

Canonical bundle: `data/products/xlab-rs7/bundle.json`. Illustration: `data/products/xlab-rs7/illustration.svg`.

## What the bundle holds

| Item | Count |
|---|---|
| Claims | 114: cited 80, probable 34 |
| Sources | 46 |
| Snapshots | 130, every one cited by a claim |
| Nodes | 50: component 16, material 14, facility 11, actor 8, product 1 |
| Edges | 61: 52 cited, 9 probable (a line is probable if any claim on it is probable) |
| Places | 19: city 13, region 1, district 1, country 4 |
| Process steps | 20 |
| Routes | 0 |
| Gaps | 22 |
| Chapters | 8 |

Claims by tier and what they cite:

Counted by the kind of the source that a claim's first citation names, with three cited claims that combine two kinds:

- **Cited (80).** Manufacturer pages (31) and manufacturer catalogs (3, including the 2026 catalog), retailer listings (21), regulatory mirrors (11, including the FCC and customs records), reportage (7), government profiles and filings (3), and the owner's statement (1). Three cited claims combine two kinds: manufacturer with retailer, regulatory mirror with retailer, and regulatory mirror with reportage.
- **Probable (34).** Industry-level statements about a material or process: manufacturer process pages (10, from Toray, Bridgestone and Maxxis), industry reporting (8), government data (5), government profiles (4), industry data (3) and reportage (2). Two more combine industry data with a manufacturer page. Every probable claim is labelled as industry-level in the app and is not confirmed for this bike.

Sources by kind: manufacturer 15, manufacturer catalog 1, retailer 4, government 4, regulatory mirror 3, reportage 6, industry reporting 6, government data 3, industry data 3, owner statement 1.

## How the bundle is built

- **Base.** `research/xlab-rs7/base.json` is the pre-merge seed. `research/xlab-rs7/findings/base-patches.json` changes it: 84 declarative operations (`set_snapshot`, `set_citation`, `set_fields`, `remove_record`, `set_top`), each with a reason. Nothing in the base file is edited by hand.
- **Findings.** `frame`, `groupset`, `wheelset` and `tires` under `research/xlab-rs7/findings/`, plus `illustration.json` for parts and hotspots. `research/xlab-rs7/chapters.json` lists the findings files in merge order and holds the eight study chapters.
- **Verification.** Before a findings snapshot is accepted, its `sha256` must match its content, and its `content` must be an exact substring of its raw capture under `research/xlab-rs7/raw/` when that folder is present. Every citation `quote` must be an exact substring of its snapshot. A failure drops the record and everything that depends on it. The final run dropped no snapshot or claim for verification; the only removals are the base patches listed in the merge log. `research/xlab-rs7/verification.json` records the re-read of each source, and rule V1 requires every snapshot of a source that failed the re-read to be marked `_unverified`.
- **Gate.** `python3 -I scripts/merge_findings.py` checks rules R14 to R19, the chain rules E1 to E5, gap rule G1, wording rule P1 (American spelling and plain wording), place rules L1 and C1, status rule H1, conflict rule K1, line rule I2 and rule V1, and writes the bundle only if all pass. `uv run --project packages/validator python -m scv_validator data/products/xlab-rs7/bundle.json` then checks the contract. The validator also reports the unverified snapshots as warnings.
- **Reproducible.** The output is a function of the base, the patches, the findings, the chapters, the verification record and the illustration. `make data-check` rebuilds it in memory and fails if the committed bundle or index differs. The check runs in CI without the raw captures, and it gives the same result with them.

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

- **Who makes what.** A brand named in a listing is `makes` only where a source says that company makes that part. Otherwise it is `brand_context`. For example, XDS is `makes` for the frame, because XDS describes its own in-house frame making; a listed XDS seatpost is `brand_context`.
- **Chain tiers.** Makers of a part are chain tier 2, and Toray as the fiber maker is tier 3. Retailers have no tier.

### Chains by hero part

- **Frame.** XDS makes the frame, and its Guangming presence is a district-level lead. Toray supplies the fiber grade named in the listings. Three Toray plants are candidate sites: Ehime (Toray's capacity table), and Decatur and Spartanburg (Toray Industries' 3 April 2017 consolidation release, and the TORAYCA manual's addresses). Carbon fiber, PAN precursor and acrylonitrile are upstream materials, with industry-level figures only. No route is drawn.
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

The 22 gaps are the study's real content. Each names what is unknown and what evidence would settle it.

- **Frame (6).** Which factory built this frame; which Toray plant made its fiber; which fiber grade; which resin; who makes the acrylonitrile for the precursor; whether company statements describe this bike at all.
- **Groupset (5).** Which Shimano plant makes this derailleur; which aluminum alloy; how the body is formed; which parts are steel; whether the Shimano site list is current.
- **Wheelset (4).** Which wheelset this bike has (C45 or C50); who makes the hubs, spokes and rims; the rim's fiber grade and resin; how Branta builds its wheels.
- **Tires (4).** Who makes the Branta tires; the compound and casing; where this tire's rubber comes from; which process steps apply to a bicycle tire.
- **General (3).** What is on this exact bicycle; how the parts reach the bike and store; who makes the power-meter electronics.

## What a reader should not conclude

- That this bike's frame, derailleur, wheels or tires were made at any named plant. The chain names candidate sites, and no source ties one to this unit.
- That the Toray grade in a listing is the grade in this frame. The listings disagree, and none is confirmed for this bike.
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

These claims cite the two sources that could not be re-read. Their snapshots are marked `web_extraction_unverified`, and each statement says so. The bundle keeps them, and the owner decides whether they stay. The gate reports each snapshot as a warning, and `--strict` fails on it.

| Claim | Source | Snapshots | What it says |
|---|---|---|---|
| `gov-xds` | Guangming District government profile | `gov-established` | Xidesheng was established in 1995 and does bicycle R&D, manufacturing, sales and service. |
| `gov-carbon` | Guangming District government profile | `gov-carbon` | The profile names a carbon-technology subsidiary. This is company context only. |
| `sumc-maker` | SUMC index page | `sumc-maker` | The company describes itself as specializing in high-end bicycle chains. This is not a batch certificate. |
| `sumc-sx12` | SUMC index page | `sumc-model` | The SX12 appears in SUMC's product series. This supports the model link, not batch provenance. |
| `sumc-address` | SUMC index page | `sumc-city` | An address in Tangxia Town, Dongguan is listed. It is not a production site. |

The statements of these five claims end with the words "as extracted on 10 October 2026; the page could not be re-read to confirm." The Vietnam customs list, the FCC mirror and the Rouleur listing were not in this group after the re-check, and their claims are unchanged.

The three SUMC statements describe the text as seen in a third-party index copy, but their snapshots record `https://sumc-chain.com/en/` as the URL. The owner should decide which is right before the claims are kept. Earlier research had also recorded that the company's own site did not open, so the SUMC claims never had a direct capture.

The Toray capture of 3 April 2017 (`frm-cma-news-2017`, posted on toraycma.com) is the source for the Decatur and Spartanburg plant links. A second Toray CMA About Us capture (`frm-cma-about-2`) is on disk but not cited, because it contains no ownership wording.

Japanese and Chinese source text: the Shimano filing quotes (`grp-c-filing-*`), the Japan-market catalog fragment (`frm-catalog-t1100`), and the Shenzhen News and Guangming profile quotes (`frm-sznews-guangming`, `gov-*`). Each statement is an English summary of the quoted text. The Guangming profile quotes are in the unverified group above.
