# RS7 seed evidence

The seed models the **published Sports Basement mechanical RS7 build** as the baseline for the owner's bike. It is not a serial-number trace and no part of the owner's bike has been inspected. The owner's statement is kept verbatim in the `owner-text` snapshot: `mechanical. just bought it from sports basement presidio`.

Canonical bundle: `data/products/xlab-rs7/bundle.json`. Illustration: `data/products/xlab-rs7/illustration.svg`.

## How the bundle is built

- Base: `research/xlab-rs7/legacy/base-v2.json`, the pre-merge schema 2.0 seed (39 claims).
- Findings: `frame`, `groupset`, `wheelset` and `tires` under `research/xlab-rs7/findings/`, plus `illustration.json` for parts and hotspots.
- `python3 scripts/merge_findings.py` writes the bundle and `data/products/index.json`. The output is a function of its inputs, so re-running it reproduces the same bytes.
- Before a findings snapshot is accepted, the script reads its raw file under `research/xlab-rs7/raw/` and checks that `content` is an exact substring and that `sha256` matches the UTF-8 content. It then checks that every citation quote is an exact substring of its snapshot. A failure drops the snapshot or claim and everything that depends on it. In the current run nothing failed: all 86 findings snapshots and 69 findings claims verified.
- Normalisations recorded by the script: five claims changed from `manufacturer_claim` to `documented` because their only sources are regulatory mirrors or a retailer (`grp-c-filing-mfg`, `grp-c-filing-japan-sites`, `grp-c-filing-overseas-sites`, `grp-c-filing-105-orders`, `grp-c-rd-cold-forged-copy`). No edge was reversed, no probable claim was removed from a firm edge, and no place precision was lowered.
- Integrity gate: `uv run --project packages/validator python -m scv_validator data/products/xlab-rs7/bundle.json`.

## What the bundle holds

| Item | Count |
|---|---|
| Sources | 54: manufacturer 19, retailer 7, reportage 6, government 5, industry reporting 5, industry data 4, government data 3, manufacturer catalogue 2, regulatory mirror 2, owner statement 1 |
| Snapshots | 129: direct HTTP capture 43, direct HTTP text 36, PDF text extraction 7, web extraction 39 (seed pass), search-result extraction 3, owner statement 1 |
| Claims | 108: cited 73, probable 35 |
| Nodes | 53: component 16, material 16, facility 11, actor 9, product 1 |
| Edges | 67: cited 58, probable 9 (derived: a line is probable if any claim on it is probable) |
| Places | 20: city 14, country 5, region 1 |
| Process steps | 24, all on hero or hero-chain nodes |
| Routes | 1 (probable, sea) |
| Gaps | 41 |

## Captured directly

Of 84 capture attempts, 66 succeeded. Raw text sits under `research/xlab-rs7/raw/` with retrieval metadata in `research/xlab-rs7/captures.jsonl`. The captured material includes:

- Manufacturer pages: XDS technology, Branta, X-LAB US RS7 specifications, connectivity FAQ, X-LAB launch announcement.
- Toray Composite Materials America pages, the TORAYCA technical manual (PDF) and Toray's production-capacity table.
- The 2026 X-LAB catalogue from the Sports-W distributor (PDF; Japan-market, Japanese text).
- Retail listings: Sports Basement RS7 and Presidio store page, Rouleur T901-B, Rose Bikes, Scheller's and Planet Bike derailleur pages, bikes.com.au C50UL.
- Shimano's FY2022 securities report text (EDINET mirror at edinetdb.jp) and a 2016 BIKE magazine visit to Sakai, Shimonoseki and Singapore.
- Government and institutional data: USGS Mineral Commodity Summaries 2026 (aluminium, bauxite, steel), ATSDR acrylonitrile profile, Cambodian CDC approval list (November 2023), Vietnam Customs cargo list (2022, base), Guangming district profile (base, earlier pass).
- Trade and industry reporting: CompositesWorld (ATA 2025), Descartes shipping report (December 2025), Spectrum News (2025), European Rubber Journal (quoting ANRPC), Shenzhen News (2024), World Stainless (2025), Light Bicycle and Slowtwitch rim and factory pages, Park Tool and BikeRadar wheel-building guides, Bridgestone Australia and JATMA on tyre manufacture, Maxxis bicycle tyre technology.
- Encyclopedia pages (secondary sources): Wikipedia on styrene-butadiene rubber and 1,3-butadiene.

## Failed to capture, so not cited

- Guangming district government profile, findings pass: SSL error. The earlier seed pass's web excerpts of the same profile remain in the bundle (base claims `gov-xds`, `gov-carbon`).
- Shimano company and location pages: HTTP 403. Shimano's own site is therefore not cited; the FY2022 filing text is the only primary company source.
- UNCTAD Review of Maritime Transport (2015, 2024, 2025) and the US BTS maritime page: HTTP 403. No sea-share statistic is cited.
- Britannica and CAMEO pages on styrene-butadiene rubber: HTTP 403. The petroleum origin of butadiene is not established.
- DT Swiss factory tour (Bikerumor): HTTP 403. Rouleur wheel blog: HTTP 429.
- Business Today (Malaysia) on Johor expansion: HTTP 403. A 2022 Johor report was captured from a different outlet but is not cited, because its completion status could not be verified.
- ANRPC primary production tables: not captured. The Thailand, Indonesia and Côte d'Ivoire figures come from European Rubber Journal reporting ANRPC data.
- Two patent PDFs for hub flanges: no extractable text, not used.
- A Chinese-language trade article on XDS carbon bases: found, not captured, not linked.
- SUMC official site: direct open timed out. Its three claims cite search-result extracts, labelled as such in their locators.

## Japanese and Chinese source text

- Shimano FY2022 filing (Japanese). Four claims quote the filing text in Japanese: `grp-c-filing-mfg` (bicycle components made and sold by the Singapore, Malaysia and Kunshan subsidiaries), `grp-c-filing-japan-sites` (Sakai head office and main plant and Shimonoseki plant listed with bicycle-component equipment), `grp-c-filing-overseas-sites` (component equipment at Singapore, Johor, Kunshan, Tianjin and Batangas) and `grp-c-filing-105-orders` (orders for the 105 group raised output at domestic and overseas bases; no plant is named). Each claim's statement is the English summary.
- Japan-market catalogue (Japanese). Claim `frm-catalog-t1100` quotes one English line and a Japanese fragment that identifies the AD9 page.
- Chinese source text. `frm-sznews-guangming` quotes a 2024 Shenzhen News sentence about Guangming district. Base claims `gov-established` and `gov-carbon` quote the Guangming profile. Each statement is the English summary.

## Coordinate honesty

Every place marker is an approximation, not a factory gate or a shipping point. Each place carries a `coordinate_note` saying what it is.

- City markers for specific plants (Sakai, Shimonoseki, Singapore, Pekan Nanas in Johor, Kunshan, Tianjin, Batangas, Decatur, Spartanburg) and for Guangming are city or town centres from general geography, not from a captured source. The filing names only "Johor", so Pekan Nanas is a town centre chosen by the researcher.
- Country markers for industry-level statements (China's stainless output, Taiwan as a named origin, Thailand, Indonesia, Côte d'Ivoire natural-rubber output) are country centres chosen by the researcher. They show where national production sits, not who supplies this bike.
- Ehime is a region marker (prefecture centre). The source names only the prefecture.
- Seed places in the base: San Francisco (store address sourced; marker schematic), Shenzhen (company association sourced; marker schematic), Dongguan (SUMC address excerpt; marker schematic) and Svay Rieng (customs consignee city; marker schematic).
- No place is at city precision on an industry-level statement. Every place whose evidence is probable only is at country precision.

## What each hero part can show on the map

- **Frame.** Maker: XDS, an actor with company-context marker in Shenzhen. No tier-2 facility is linked to this frame by an edge; no factory is tied to it. Tier 3: Toray Ehime (region), Toray CMA Decatur and Toray CMA Spartanburg (cities), each linked to the fibre or precursor step. PAN precursor and carbon fibre have no marker. Its one route is Ehime to Guangming (probable).
- **Rear derailleur (Shimano groupset).** No located upstream place. Shimano has no marker. The seven Shimano plants have markers but are linked to Shimano only, not to this derailleur. Aluminium, steel, alumina and bauxite have no markers. No route.
- **Wheelset.** Tier 2: Taiwan Hepu bearings (country marker, from one retailer listing of a sibling model). Tier 3: stainless spoke wire (China national output, probable). The carbon rim has no marker. No route.
- **Tyres.** No tier-2 maker is linked. Tier 3: natural rubber (Thailand, Indonesia and Côte d'Ivoire country markers, probable). Other materials have no marker. No route.

## Known limits

- Routes: four probable routes were proposed. Three were dropped because no claim on the route names one of its endpoint places (San Francisco for frame, Johor and Svay Rieng for the groupset). The remaining Ehime to Guangming route rests on a trade-wide container statistic (probable) and two cited endpoint claims. No claim states this lane.
- The base edge `xds-cambodia-context` joins two placed nodes, so a globe arc will be drawn between Shenzhen and Svay Rieng. Its claim says the customs record does not show any movement of this bicycle. Context edges should not be drawn as supply arcs.
- Several sources share a URL under separate source records (for example `tech` and `frm-xds-tech`). They are kept as separate captures.
