# Initial MVP validation

Validated locally on 2026-10-10 UTC (2026-10-09 in San Francisco).

The final RS7 bundle has 16 component groups, 25 nodes, 39 claims, 43 retained excerpt snapshots, 14 source records, 37 cited relationships, five specification-conflict pairs, four contextual city markers, and eight explicit research gaps.

- The deterministic integrity gate passed with no findings.
- All 24 Python tests passed, covering altered evidence, bad references, source/scope checks, inference/conflict errors, unauthenticated access, draft isolation, publication revalidation, and byte preservation.
- End-to-end browser checks passed in installed Chrome at desktop and mobile widths: component search, view switching, all graph nodes/relationships, keyboard relationship evidence, captured-excerpt expansion, drawer focus trapping, and exact quote/locator/hash/timestamp display.
- The published API response, browser download, private browser upload, and subsequent publication preserved the seed JSON bytes identically.
- Direct-capture audit passed original-file and extracted-text hashes. Thirty citation occurrences matched captured text exactly; 15 had no direct text capture. These are textual comparisons, not semantic or truth verification.
- The final seed generator produced byte-identical output when rerun. It retains the captured evidence timestamp rather than inventing a new retrieval time when rebuilding.

Final canonical parsed-JSON SHA-256:

```text
dc8e247f735585ef9d94ac1e7e438aa094361a848b47346274ae55606854817d
```

Final raw UTF-8 JSON SHA-256:

```text
933b9ef05441f38ee29936b401877542ee7fc63d393fc2aa709e9902aa4cd607
```

Preview/QA servers were stopped after verification. The local database contains the checked RS7 record; run `python3 -m backend.server` from the project to view it. This MVP has not been deployed. Owner-unit parts, exact factories, and transport routes remain unresolved.

[Desktop preview](preview-desktop.png)
