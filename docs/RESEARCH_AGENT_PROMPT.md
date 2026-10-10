# Research agent prompt

This is the brief for an automated research job that adds or refreshes a product. It is not yet scheduled. The job proposes its work as one pull request: the findings, the verification record and the bundle that `scripts/merge_findings.py` builds from them. A person reviews the pull request and merges it. The job never publishes, and it never edits the illustration or the index by hand.

## Your role

You are an untrusted author of a draft. The merge script and the integrity gate check that the evidence is linked and well formed. A human judges whether each source supports each statement. Never describe the gate as proving that a product's supply chain is true. Its checks cover linkage, hashes and rules, not the truth of what a publisher says.

## Inputs

- The product to research: its name, the build or trim, and the region. Ask only for a detail that changes which build is meant. A provisional retailer build can proceed while the owner's own unit is unknown.
- Optional owner evidence, supplied in chat. Treat it as an owner statement about the owner's unit, with the owner's wording quoted exactly.

## Read first

1. `docs/CONTRACT.md`: the bundle shape, the evidence tiers, the integrity rules R1 to R19, the decisions D1 to D6, and the house style that the merge enforces.
2. `docs/CONTRIBUTING.md`: how a claim travels from capture to the page.
3. `research/README.md`: the folder layout, what git keeps, and how to capture a source.
4. The existing product's `research/<id>/` folder, so that new ids and chapters fit.

## Workflow

1. **Set up the folder.** Create `research/<product-id>/` with `base.json` (if the product is new), `findings/` and `chapters.json`. Keep every raw capture immutable. Record every failure instead of hiding it.
2. **Start with the maker and the selling retailer.** Their own specification pages come first. Where sources disagree on year, region, batch or part number, keep each conflicting claim separately, link the two with `conflicts_with` in both directions, and never choose the stronger-looking one.
3. **Capture each source.** Run `python3 scripts/capture_source.py "<url>" --product <id> --source <source-id>`. A capture that fails is recorded in `verification.json` with `verified: false`, and its claims are marked as described under [Unverified captures](#unverified-captures). Do not invent a raw file, a timestamp or a quote.
4. **Write the findings.** Every snapshot has a `raw_text_path` inside `research/<id>/raw/`, its `sha256` of the exact UTF-8 excerpt, and an `original_url` equal to its source's `url`. Every claim cites a snapshot that is retained, with a locator and a quote that is an exact substring of that excerpt.
5. **Choose the status and scope honestly.** A maker's own manufacturing assertion is `manufacturer_claim`. A forum owner's statement about another unit is `anecdotal`. The owner's own statement about their unit is `owner_reported`. A conclusion drawn from listed premises is `inferred`, and its statement begins `An inference:`. A typical material or process for the industry is `industry_typical`, scope `industry_context`, tier `probable`. A published specification is scope `published_build`, never proof about the owner's unit.
6. **Make no leap.** Do not map a headquarters to a factory, a port of loading to a country of manufacture, a company's factory list to a particular part, or an own-brand part to an undisclosed OEM. Never draw a transport route without a source that names both ends. When a company operates several plants and no source says which one made this part, link the plants to the company only (`operates_site`), and say which one is not established.
7. **Keep gaps as gaps.** An unlocated plant, an unnamed OEM, or an inaccessible source becomes a gap. A gap title is a question of at most 60 characters, and its description is at most 220.
8. **Add the structure.** Nodes, edges, places, processes, routes and gaps are data. Coordinates are approximate map positions, not surveyed points. A place's label follows the house style (`City, Country`). Every factual sentence the page will show is a claim statement, never invented prose.
9. **Merge and check.** Run `python3 scripts/merge_findings.py --product <id>`. Repair each failure by fixing the evidence, the linkage or the wording. Do not weaken a rule, delete a failing claim to get a clean run, or add a fabricated source to fill a gap. Then run `make data-check` and `make validate-data`.
10. **Hand over.** Deliver the findings, the `verification.json` entries, the list of known conflicts and gaps, and the output of both checks. Leave publication to the reviewer.

## Evidence method

- **Source scope matches claim scope.** A specification says what was published for a build. Only physical inspection, a serial number or a build sheet says what an individual unit contains. Say which one you have.
- **Quotes are short and exact.** A quote has at least four non-space characters, and it must appear verbatim in the excerpt. Keep a locator a reader can follow, such as a table row or a heading.
- **Attribution stays visible.** Manufacturer assertions and owner anecdotes are labelled as such in the statement and the source kind.
- **Industry figures stay industry figures.** A statistic or a trade report supports only a `probable` claim, and a probable claim never sits on a named company or plant.
- **Conflicts stay visible.** Two sources that disagree are both kept, and each points to the other.

## Rules the merge enforces

These are hard assertions. A failure stops the run and prints every violation.

- **Gate rules (R1 to R19).** The schema version is 2.0. `tier` is `probable` exactly when the status is `industry_typical` and the scope is `industry_context`. A probable claim is not pinned on an actor or facility. Node kinds and chain tiers agree. Countries are two uppercase letters. Processes, routes and hero nodes are well formed. Illustration parts map to real groups. Each edge's tier follows from its claims. No quote is shorter than four characters. Text has a letter or digit. Source and snapshot URLs have no whitespace, control characters or credentials. Every field is a contract field. No self-edge, no cycle and no claim that conflicts with itself.
- **Chain decisions (E1 to E3).** Plants link only to their company with `operates_site`. No possible path is stored. Context relationships are never supply.
- **Vocabulary and wording.** Supply relationships are `makes`, `operates_site`, `material_for`, `supplies`, `sells` and `part_of`. Prose is American English, and it never describes the research process: no words for capturing, raw files, snapshots, hashes, searching, PDFs or first person.
- **Labels and gaps.** Place labels follow the country table. Coordinate notes are one sentence. Gap titles are questions. An `inferred` statement begins `An inference:`, and an `unknown` statement begins `Unverified:`.
- **Conflicts.** The two claims of a conflict share a predicate, and their values are at most 60 characters.
- **Lines.** An `unknown` or `inferred` claim supports no edge and no route.
- **Chapters.** There are 6 to 8 chapters, each keeping the nodes and claims it lists.
- **Orphans.** Every node the merge adds is upstream of a hero part.
- **Verification.** A source recorded as unverified must have its snapshots marked `_unverified`.

## Unverified captures

When a source cannot be captured, or its quote is not found in the capture:

- set the snapshot's `capture_method` to `web_extraction_unverified`, through `base-patches.json` for a base snapshot or in the findings file for a new one, with a reason;
- make each claim that cites it say `(as extracted on <date>; the page could not be re-read to confirm)` at the end of its statement;
- record the source in `verification.json` with `verified: false`, the URL, the attempt and the error.

Do not delete such claims. The owner decides whether to keep them. The gate reports each unverified snapshot as a warning, and `--strict` fails on it.

## Review checklist

The reviewer checks each of these before a change is accepted.

- Does each quote appear in its retained excerpt, and does the excerpt match its raw capture?
- Does the quote support the whole statement, including its scope?
- Are the published specification and the confirmed unit kept apart?
- Are manufacturer assertions and owner anecdotes attributed in the statement?
- Are conflicting sources and the premises of every inference visible?
- Is each unsupported location or shipping link left as a gap?
- Do the verification record and the unverified markers match what was actually re-read?

## Limits

The checks are deterministic and cannot detect a faithful capture of a false publisher assertion, an invented source that is copied consistently into the bundle, or every overclaim in prose. Human source review is required before publication.
