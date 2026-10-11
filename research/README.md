# Research

Each product has one folder here, `research/<product-id>/`. The merge script reads it and writes the product's bundle to `data/products/<product-id>/bundle.json`. A new folder starts from `make new-product`, which writes an empty scaffold and never overwrites: the merge refuses a scaffold until its findings exist. This page says what is in a folder, what git keeps, and how to add or re-check a source.

## What is in a product folder

| Path | Tracked | What it is |
| --- | --- | --- |
| `base.json` | yes | The schema 2.0 starting bundle: the sources, short excerpts, claims, nodes and edges from the first research pass. The merge starts from it and never edits it in place. Its `subtitle` and `product_scope` are the item's own wording. |
| `meta.json` | yes | The catalogue fields the bundle carries under schema 2.1 and 2.2: `number`, `category`, `summary`, `revised_at` (optional), `journey` (optional), each node's `lead_claim_ids`, and `summary_facts` (optional: the one count of candidate sites the summary states, checked against the bundle, see [CATALOG.md](../docs/CATALOG.md#catalog-fields)). Written by hand, with the reasons for each lead claim in the review. The merge reads it and writes the fields into the bundle; no finding sets them. The rules are in [CONTRACT.md](../docs/CONTRACT.md#added-in-version-21). |
| `findings/<name>.json` | yes | One findings file per hero part or group (`frame`, `groupset`, `wheelset`, `tires`). Each holds sources, snapshots, claims, nodes, edges, places, processes, routes and gaps. A place names its record in the registry with `registry_id`, and an actor names its maker with `registry_id`. |
| `findings/base-patches.json` | yes | Declarative changes to `base.json`: `set_snapshot`, `set_citation`, `set_fields`, `remove_record` and `set_top`. Each carries a reason. Optional: the merge reads no patches when the file is missing, and a scaffold writes it empty. |
| `findings/illustration.json` | yes | Written by `python3 scripts/illustrations/check_illustration.py --write <id>` from the drawing in `data/products/<id>/illustration.svg`. The first item is the exception: its own generator, `scripts/illustrations/xlab_rs7.py`, writes it. Holds the part groups, explode offsets and hotspots. |
| `chapters.json` | yes | The order in which findings files are merged (`findings_files`), and the study chapters (`chapters`), six to eight. |
| `CHANGELOG.md` | yes | The study's changelog. The scaffold writes its first heading; each revision adds a dated entry (see [CONTRIBUTING.md](../docs/CONTRIBUTING.md#each-items-study)). |
| `findings/example.json.txt` | yes | A complete example of one source, snapshot, node, claim, edge, place, process and gap. It is not merged. `findings/README.md` says what each file is. |
| `verification.json` | yes | The result of the last re-read of each source: its URL, when it was captured, whether its quotes were found, and how. It also holds the acknowledged warnings (`acknowledged_warnings`: a snapshot's `snapshot_unverified_capture`, with a reason, the day it was acknowledged and a review date) and the acknowledged link failures (`acknowledged_links`: a URL the link checker cannot reach, with the same fields). `make revalidate` fails when a warning has no acknowledgement or its review date has passed. |
| `raw/` | **no** | Captured publisher pages and their extracted text. Ignored by git. |
| `captures.jsonl` | **no** | One line per capture run, including refused and failed runs. Ignored by git. |
| `legacy/` | **no** | Files from before contract 2.0. Ignored by git. No script reads them. |

The bundle, its index entry and its illustration are generated. They are tracked under `data/`, not here. The catalogue's `catalog.json` is generated into `apps/web/public/products/` by `scripts/sync_products.py`, and git ignores it.

## The shared registry

Makers (companies, brands and retailers) and places are records in [`data/registry/`](../data/registry/): `makers.json` and `places.json`. Each record has a stable id, `mk-` for a maker and `pl-` for a place, and each is written once for every study that names it. A study names its records; it does not copy them. Registry first: a maker or place with a public source gets a record before the study names it. `local` is only for a one-off entity with no public record.

- An actor node carries `registry_id`, the maker's id. A facility may carry `place_registry_id`, its place's id. A place carries `registry_id`.
- The merge fills each label, country and coordinate from the record. A node label may be the record's label or one of its aliases, and the merged label is always the record's. A place takes every value from its record, and the merge prints each difference.
- An entity with no record is marked `"registry": "local"` with a `registry_reason`. Use this for a one-off entity only: the study's own record is written first, whenever a source gives the maker or place a name.
- `scripts/check_products.py` checks every bundle against the records and warns about a record that no study names. `scripts/sync_products.py` writes `registry-index.json`, the studies that name each record.

Adding a second study from a maker that already has a record means naming that record by its id. It means no new record, and nothing to retype.

## What is tracked, and why

Git keeps the things a reader needs to check the bundle: the excerpts that its quotes come from, the findings, the patches with their reasons, and the record of which sources were re-read. It does not keep the full publisher pages in `raw/`. Those are the publishers' copyrighted work, they are much larger than the excerpts, and the bundle needs only the quoted text. Each excerpt is identified by its SHA-256, so a reader can check it against a copy they hold.

The manifest in `captures.jsonl` stays private for the same reason. It records paths and failures on the researcher's machine.

## How the merge uses raw captures

`scripts/merge_findings.py` verifies every findings snapshot, and every base snapshot that a patch replaces, against its raw file. The content must be an exact substring of the raw text.

- With `raw/` present, the check runs in full.
- With `raw/` absent, which is the case in a fresh clone and in CI, the script still checks each snapshot's sha256, each quote's presence in its snapshot, and each URL. It prints one line saying raw verification was skipped.
- `--require-raw` turns the absence into an error. Use it on the researcher's machine before a release.

The output is the same either way, because the raw check can only drop a snapshot that does not match its capture. A match is the expected result, so `make data-check` passes in both cases. A mismatch would show up only where the raw file exists.

## Re-capturing a source

From the repository root:

```sh
python3 scripts/capture_source.py "https://example.com/page" --product xlab-rs7 --source <source-id>
```

The script fetches the URL, stores the bytes in `raw/<source-id>-<digest>.html` (or `.pdf`), extracts the text of an HTML page into a `.txt` beside it, and appends one row to `captures.jsonl`. It follows at most five redirects, refuses any address that is not public, stops after 10 MB or 60 seconds, and never retries on its own. A TLS failure is recorded as a failure. It is not bypassed.

Then, for each quote the bundle cites on that source:

1. Find the quote in the captured text. Exact match first, then match after collapsing whitespace. The capture tool extracts text from HTML only, so a PDF needs a text extraction outside the tool. Record the tool used in `verification.json`.
2. If every quote is found, record the source in `verification.json` with `verified: true`, the capture time and the method. If a quote is not found, or the capture fails, record `verified: false`.
3. If `verified` is false, the source's snapshots must carry an `_unverified` capture method, set through `base-patches.json` or the findings file. Each claim that cites them must say in its statement that the text was extracted and could not be re-read. The merge fails if this is missing (rule V1), and the gate reports a warning on each such snapshot.
4. Run `make data-check`, then `make validate-data`.

Do not edit anything under `raw/`. The merge verifies content against it.

## Other things to know

- `legacy/` holds the pre-2.0 bundle that the first research pass produced. It is kept on the researcher's disk only. Nothing reads it, and it can be deleted.
- `chapters.json` names the findings files in merge order. A findings file that is not listed there is a failure, so a stray file cannot slip into the bundle.
- The merge script is generic. Everything product-specific is data in this folder, and the illustration generator is the one product-specific script.
