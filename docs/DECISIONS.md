# Decisions

Short records of the decisions this project has made, in the order they shaped it. Each record is one paragraph: the context, the decision and its cost. A decision is changed by a new record that names the one it replaces, never by editing an old one.

## ADR-1: Static site instead of a server

**Date:** 2026-10-10. **Status:** accepted. The first version was a local-first stdlib Python server with a SQLite store and a private review token, and it is gone. The product is a set of published facts that change only when a researcher adds a claim, so nothing needs to run per visit, and a server would add a store, secrets and an attack surface that the study does not need. The site is built once, its data is a file in the repository, and GitHub Pages serves it. The cost is that a change to the data needs a build and a deploy, and that a reader cannot submit anything back.

## ADR-2: The Python gate is the trust anchor, with a TypeScript mirror for runtime

**Date:** 2026-10-10. **Status:** accepted. The integrity rules live in `packages/validator`, a Python package with its own tests and a 95% coverage floor, and CI and the pre-commit hook run it on every bundle. The web app also parses each bundle with a zod schema before it draws anything, so a malformed bundle shows an error and never a half-drawn page. The two must agree, and a change to a rule starts in the Python gate and is mirrored in `apps/web/src/contract`. The cost is two implementations of the schema to keep in step, which the web tests and the fixture check exist to catch.

## ADR-3: Two evidence tiers, plus company sites and possible paths

**Date:** 2026-10-10. **Status:** accepted. A claim is either `cited`, meaning a named source says it about this product or company, or `probable`, meaning it is typical for the industry and not confirmed for this bike. Probable claims are drawn dashed and labelled in words, and they may never be pinned on a named company or plant. Two further marks sit beside them: a hollow ring for a company site, which is a plant the maker operates and which is not linked to this part, and a dotted hairline for a possible path, which is derived in the app and never stored. The cost is a richer legend that a reader must learn, and four marks where a simpler map would have had one.

## ADR-4: Candidate sites are linked to makers, not to parts

**Date:** 2026-10-10. **Status:** accepted. A source often says that a company operates several plants, but no source says which plant made a given part. The merge therefore links each plant to its company with `operates_site` and links the company to the part with `makes`. The plants then appear upstream of the part as sites the maker operates, with a note that which one made it is not established. A plant is never linked to a product or part directly unless a source says so about this product. The cost is that the map shows several candidates where a reader might want one answer, which is the honest state of the evidence.

## ADR-5: Routes without leg-level evidence are removed

**Date:** 2026-10-10. **Status:** accepted. A shipping route is a claim that goods travelled between two named places, and the merge draws one only when a route claim names both endpoints, with its own quote. A route whose endpoints are not named in its claims is dropped with a line in the ledger, so the map never shows a lane that no source supports. Edges whose two ends both have places are also drawn as arcs, at the tier their claims give. The current bundle has no routes. The globe's arcs come from edges whose two ends are both placed, and possible paths are derived in the app. The cost is a sparse map of shipments, which is the correct result for this study.

## ADR-6: The bundle is the canonical artefact, built by a merge script

**Date:** 2026-10-10. **Status:** accepted. Research findings, base patches and the illustration are inputs. `scripts/merge_findings.py` turns them into `data/products/<id>/bundle.json` and the index, and the app reads only those files. The merge is a pure function of its inputs, so `make data-check` can rebuild the bundle and fail when the committed copy differs, and it does this in CI without the private raw captures. The merge also enforces house-style rules that the gate does not, and it writes nothing when one fails. The cost is that a change to a claim touches several files, which the contributing guide walks through.

## ADR-7: Trunk-based flow with one aggregate check

**Date:** 2026-10-10. **Status:** accepted. Every change is a short-lived branch that is squash-merged into `main`, and every commit on `main` is deployed. The branch ruleset requires two checks: `ci-ok`, an aggregate that fails if any gate job fails, and `pr-title`, which enforces Conventional Commits. It also requires linear history and squash merges. The cost is that a new gate job must be added to `ci-ok` by hand, which the CI file's header warns about, and that the ruleset requires no approving review while there is one maintainer, so review is a checklist rather than a second pair of eyes.

## ADR-8: Self-hosted fonts and a restrictive Content Security Policy

**Date:** 2026-10-10. **Status:** accepted. The typefaces are installed as packages and served from the site's own origin, so no font request reaches a third party, and the page sets a Content Security Policy that allows scripts and connections only from the origin. GitHub Pages cannot send response headers, so the policy is a meta tag, and it cannot forbid framing. The policy allows inline styles because the layout sets positioned styles from code. The cost is a larger deploy and a policy that a determined embedder could still frame, which the security notes state.

## ADR-9: globe.gl for the globe, with its cost accepted behind a lazy chunk

**Date:** 2026-10-10. **Status:** accepted. The hero sequence needs a three-dimensional globe with arcs and labels, and react-globe.gl on three.js is the mature option that fits the editorial look: a paper-coloured sphere with fine lines and orange arcs. Its bundle is large, and the cost is accepted because the globe is loaded as a separate chunk after the first paint, behind `React.lazy`, and the entry script has its own, much smaller budget. The page remains readable, and the illustration and captions work, while the globe loads or where WebGL is missing. Two gzip budgets, one for the entry script and its preloads and one for all JavaScript, are set in the Makefile and checked by `make size`, and raising one needs a reason in the same change.

## ADR-10: Autoplay is off by default

**Date:** 2026-10-10. **Status:** accepted. A reader who opens the page sees the first step and chooses whether to play the journey, because a page that moves on its own competes with the text and the evidence and is hard to read on a slow connection. The only autoplay is record mode, `?record=1`, which exists to capture a walkthrough and holds each step for five seconds. The cost is one extra press for a reader who would have watched, which the design accepts in return for a page that reads at the reader's pace.

## ADR-11: Each commit on main is gated once, and the deploy follows the CI run

**Date:** 2026-10-10. **Status:** accepted. The first arrangement ran the full gate on every push to `main` twice: once as the CI workflow's own push run, and once because the deploy workflow called the CI workflow before it built. The gate is the same work, so the second run added minutes without adding a check. The decision is that CI runs on pull requests, the merge queue, pushes to `main` and manual dispatch, and that `ci-ok` is reported by that run on every commit, so the required check exists on each commit on `main` as well as on each pull request. The deploy workflow is triggered when a CI run completes. It acts only on a successful run for a push or a manual dispatch on `main`, it checks out the exact commit that run tested, and it skips the deploy if `main` has moved on. A redeploy is a manual CI run on `main`. The cost is that the deploy is one workflow run behind its gate, and that a green gate on `main` alone does not publish anything until the deploy job succeeds. That job is visible on the same commit, and a failed deploy leaves the previous site in place. This record replaces the arrangement in which the deploy workflow called the CI workflow itself.
