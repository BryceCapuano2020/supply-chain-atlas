# Local entry points. `make ci` is the full gate, in the order CI runs it. Each CI job runs the targets
# named in its step, so the commands are the same; the exceptions are listed in docs/CONTRIBUTING.md (CI).
# Prerequisites: Node 22, uv, make, python3 (3.11+), actionlint and shellcheck for `lint-actions`
# (brew install actionlint shellcheck), and Chromium for the end-to-end tests (`make browsers`).
SHELL := /bin/sh
.DEFAULT_GOAL := help

PY_PROJECT := packages/validator
# Web test fixtures: fictional bundles the web tests use, gated like the products. Two items of different
# kinds, so a rule that holds for one item only is caught.
TEST_FIXTURES := apps/web/src/test/fixtures/test-bike.bundle.json apps/web/src/test/fixtures/test-kettle.bundle.json
BUNDLES := $(wildcard data/products/*/bundle.json)
# Extra flags for the integrity gate. The scheduled revalidation sets --strict (see revalidate.yml).
VALIDATOR_FLAGS ?=
# Lighthouse CI, pinned here and in CONTRIBUTING.md. Run through npx, so it is not a dependency.
LHCI_VERSION := 0.15.1

# Bundle size budgets, in KiB of gzipped JavaScript: the only place they are set. `make size` prints the sizes it
# measures, and docs/CONTRIBUTING.md says when a budget may change. Keep them as small as the build allows.
ENTRY_BUDGET_KB ?= 122
TOTAL_BUDGET_KB ?= 444

.PHONY: help install install-web install-py dev hooks browsers \
	lint lint-web lint-py lint-actions lint-hooks lint-docs \
	typecheck typecheck-web typecheck-py \
	test test-web test-py coverage-py \
	validate-data data-check illustration-check revalidate new-product build size e2e e2e-run \
	visual visual-update lighthouse recording clean-clone-check ci

help:
	@echo "make install       install web and validator dependencies (npm install scripts off)"
	@echo "make install-web   npm ci --ignore-scripts for the workspace"
	@echo "make install-py    uv sync --locked for packages/validator"
	@echo "make dev           the web app's Vite dev server (predev syncs the product data)"
	@echo "make hooks         point git at the committed hooks in .githooks"
	@echo "make browsers      install Chromium for Playwright (explicit, not run by npm ci)"
	@echo "make lint          lint-web lint-py lint-actions lint-docs"
	@echo "make lint-web      Prettier check and ESLint for apps/web"
	@echo "make lint-py       Ruff check and format for the validator and scripts/"
	@echo "make lint-actions  actionlint on the workflows, after lint-hooks"
	@echo "make lint-hooks    shellcheck on .githooks/*"
	@echo "make lint-docs     README and docs/*.md: every path and make target they name must exist"
	@echo "make typecheck     typecheck-web typecheck-py"
	@echo "make typecheck-web tsc --noEmit for apps/web (strict)"
	@echo "make typecheck-py  mypy (strict) over the validator and scripts/"
	@echo "make test          test-web test-py"
	@echo "make test-web      Vitest with coverage for apps/web"
	@echo "make test-py       pytest for the validator and scripts, then the coverage floor"
	@echo "make coverage-py   the 95% validator coverage floor; prints the scripts' coverage"
	@echo "make validate-data integrity gate on every bundle, plus the product folder check"
	@echo "make data-check    bundle, index, illustrations, and the changelog check, against the committed files"
	@echo "make illustration-check ID=<id>  one item's illustration against docs/ILLUSTRATIONS.md, and its findings"
	@echo "make revalidate    the weekly revalidation locally: errors fail; warnings fail unless acknowledged"
	@echo "make clean-clone-check  HEAD plus the working tree's tracked changes, in a temporary copy, through the CI steps"
	@echo "make new-product   scaffold research/ID/ for a new item: ID= NUMBER= TITLE=\"...\" CATEGORY=\"...\" (no findings, no bundle)"
	@echo "make build         production build of apps/web (dist is served by e2e)"
	@echo "make size          bundle-size budget check, run after build"
	@echo "make e2e           build, then Playwright (e2e-run on the built dist)"
	@echo "make e2e-run       Playwright alone; E2E_PORT and E2E_SUB_PATH_PORT choose the ports"
	@echo "make visual        the visual-regression suite, in the pinned Playwright image when Docker runs"
	@echo "make visual-update the same suite, writing new baselines (review every changed image first)"
	@echo "make lighthouse    Lighthouse CI on apps/web/dist: the home page and the first two items of catalog.json"
	@echo "make recording ASPECT=16x9  builds, serves and captures the recording frames to recording/ASPECT (FPS=30)"
	@echo "make ci            every make-based check CI runs, in CI order"
	@echo "make help          this list"

install: install-web install-py

install-web:
	npm ci --ignore-scripts

install-py:
	uv sync --project $(PY_PROJECT) --locked

dev:
	npm run dev

hooks:
	git config core.hooksPath .githooks

browsers:
	npm exec --workspace apps/web -- playwright install --with-deps chromium

lint: lint-web lint-py lint-actions lint-docs

lint-web:
	npm run format:check
	npm run lint

lint-py:
	cd $(PY_PROJECT) && uv run ruff check
	cd $(PY_PROJECT) && uv run ruff format --check
	uv run --project $(PY_PROJECT) ruff check --config $(PY_PROJECT)/pyproject.toml scripts
	uv run --project $(PY_PROJECT) ruff format --check --config $(PY_PROJECT)/pyproject.toml scripts

# The git hooks are shell scripts, so they are checked with shellcheck. CI's ubuntu-latest runner has it.
lint-hooks:
	@command -v shellcheck >/dev/null 2>&1 || { echo "shellcheck not found: brew install shellcheck" >&2; exit 1; }
	shellcheck .githooks/*

lint-actions: lint-hooks
	@command -v actionlint >/dev/null 2>&1 || { echo "actionlint not found: brew install actionlint" >&2; exit 1; }
	actionlint

# Stdlib only. Every repository path and `make` target that README.md and docs/*.md name must exist.
lint-docs:
	python3 scripts/check_docs.py

typecheck: typecheck-web typecheck-py

typecheck-web:
	npm run typecheck

typecheck-py:
	cd $(PY_PROJECT) && uv run mypy

test: test-web test-py

test-web:
	npm run test

test-py:
	cd $(PY_PROJECT) && uv run pytest
	$(MAKE) coverage-py

# The validator package must reach 95% line coverage. The repository scripts are reported separately
# and are not gated by a number. Run after test-py, which writes the data file.
coverage-py:
	cd $(PY_PROJECT) && uv run coverage report --include='*/src/scv_validator/*' --fail-under=95
	cd $(PY_PROJECT) && uv run coverage report --include='*/scripts/*'

validate-data:
	@set -eu; \
	for bundle in data/products/*/bundle.json; do \
		[ -f "$$bundle" ] || { echo "No bundles found at data/products/*/bundle.json" >&2; exit 1; }; \
		uv run --project $(PY_PROJECT) python -m scv_validator $(VALIDATOR_FLAGS) "$$bundle"; \
	done
	uv run --project $(PY_PROJECT) python scripts/check_products.py
	@for fixture in $(TEST_FIXTURES); do \
		[ -f "$$fixture" ] || { echo "validate-data: web test fixture $$fixture is missing" >&2; exit 1; }; \
		echo "validate-data: gate on web test fixture $$fixture"; \
		uv run --project $(PY_PROJECT) python -m scv_validator $(VALIDATOR_FLAGS) "$$fixture"; \
	done

# Scaffolds research/ID/ with empty findings. It refuses to overwrite and never writes a bundle.
new-product:
	@test -n "$(ID)" && test -n "$(NUMBER)" && test -n "$(TITLE)" && test -n "$(CATEGORY)" || { echo 'usage: make new-product ID=<id> NUMBER=<n> TITLE="<title>" CATEGORY="<category>"' >&2; exit 2; }
	python3 -I scripts/new_product.py --id "$(ID)" --number "$(NUMBER)" --title "$(TITLE)" --category "$(CATEGORY)"

# Determinism: the committed bundle, index and illustration must be exactly what the scripts build.
# Stdlib only, so it needs no uv environment. Raw captures are optional (see research/README.md).
# Every item's illustration is checked against the standard, and each revised item has a changelog entry.
data-check:
	python3 scripts/merge_findings.py --check
	python3 scripts/illustrations/xlab_rs7.py --check
	python3 scripts/illustrations/check_illustration.py --check --all
	python3 -I scripts/check_acknowledged.py changelog

# One item's illustration against the standard in docs/ILLUSTRATIONS.md, with its proposal compared with
# the committed findings. ID is the item's id, as in its address.
illustration-check:
	@test -n "$(ID)" || { echo 'usage: make illustration-check ID=<id>' >&2; exit 2; }
	python3 scripts/illustrations/check_illustration.py --check "$(ID)"

# The weekly revalidation, locally. Errors fail. Warnings fail only when they are not acknowledged in
# research/<id>/verification.json, or their review date has passed. A revised item needs a changelog entry.
# The link check runs in revalidate.yml, and its report is compared by scripts/check_acknowledged.py links.
revalidate:
	$(MAKE) validate-data
	@set -eu; \
	report=$$(mktemp "$${TMPDIR:-/tmp}/scv-revalidate.XXXXXX"); \
	trap 'rm -f "$$report"' EXIT; \
	uv run --project $(PY_PROJECT) python -m scv_validator --json $(BUNDLES) $(TEST_FIXTURES) > "$$report"; \
	python3 -I scripts/check_acknowledged.py warnings "$$report"; \
	python3 -I scripts/check_acknowledged.py changelog

build:
	python3 scripts/sync_products.py --require-products
	npm run build

size:
	python3 scripts/check_bundle_size.py --entry-budget-kb $(ENTRY_BUDGET_KB) --total-budget-kb $(TOTAL_BUDGET_KB)

e2e: build e2e-run

# Runs the suite against the existing apps/web/dist and syncs the products for the sub-path build itself,
# so it needs no build of its own. CI runs this on the dist that the build job uploaded.
e2e-run:
	npm run e2e

# The visual suite compares screenshots with baselines made on one platform, so it runs in the Playwright
# image that the project's Playwright version names (the image tag is that version). With Docker running,
# the suite runs in that image, with its own node_modules. Without Docker it runs on this machine, and the
# result is valid for this platform only. The baselines and the refresh policy are in docs/CONTRIBUTING.md.
VISUAL_ARGS ?=
visual-run: build
	@set -eu; \
	if docker info >/dev/null 2>&1; then \
		version=$$(npm exec --workspace apps/web -- playwright --version | awk '{print $$2}'); \
		image="mcr.microsoft.com/playwright:v$$version-noble"; \
		echo "visual: running in $$image"; \
		docker run --rm --ipc=host -e CI=$${CI:-} -e SCV_VISUAL=1 \
			-v "$(CURDIR)":/work -v /work/node_modules -v /work/apps/web/node_modules -w /work \
			"$$image" sh -c "npm ci --ignore-scripts && npm run visual$(VISUAL_ARGS) -w apps/web"; \
	else \
		echo "visual: Docker is not running, so this is the host platform, not the pinned image." >&2; \
		echo "visual: its baselines are for this platform only; see docs/CONTRIBUTING.md." >&2; \
		npm run visual$(VISUAL_ARGS) -w apps/web; \
	fi

visual:
	$(MAKE) visual-run VISUAL_ARGS=

visual-update:
	$(MAKE) visual-run VISUAL_ARGS=:update

# Lighthouse CI on apps/web/dist, which must exist (make build). It serves the dist itself and audits the
# catalog, then the first two items of the built catalog.json, so a second item is measured without an edit
# here. Chrome is the Chromium that Playwright installs (make browsers), so the browser version is the repo's.
# CHROME_PATH overrides it. Assertions that do not depend on the runner's speed fail the target. Performance
# and the largest contentful paint are warnings, recorded in the report (docs/CONTRIBUTING.md, Lighthouse).
lighthouse:
	@test -f apps/web/dist/index.html || { echo "lighthouse: apps/web/dist is missing; run make build first" >&2; exit 1; }
	@test -f apps/web/dist/products/catalog.json || { echo "lighthouse: apps/web/dist/products/catalog.json is missing; run make build first" >&2; exit 1; }
	@set -eu; \
	chrome="$${CHROME_PATH:-}"; \
	if [ -z "$$chrome" ]; then chrome=$$(cd apps/web && node -p "require('@playwright/test').chromium.executablePath()"); fi; \
	test -x "$$chrome" || { echo "lighthouse: no Chromium at $$chrome; run make browsers, or set CHROME_PATH" >&2; exit 1; }; \
	urls=$$(python3 -I -c "import json, sys; catalog = json.load(open(sys.argv[1], encoding='utf-8')); print('/'); [print('/items/%s/' % entry['id']) for entry in catalog[:2]]" apps/web/dist/products/catalog.json); \
	args=""; for url in $$urls; do args="$$args --collect.url=$$url"; done; \
	echo "lighthouse: auditing $$(echo $$urls) with $$chrome"; \
	CHROME_PATH="$$chrome" npx --yes @lhci/cli@$(LHCI_VERSION) autorun --config=apps/web/lighthouserc.json $$args

# The recording as frames: the record view of the first item, stepped through its whole timeline at FPS, one PNG
# per frame in recording/ASPECT/. The site is built, then served from apps/web/dist on RECORDING_PORT for the
# capture, and the server stops when the capture ends. The script prints the ffmpeg command for the MP4
# (apps/web/scripts/capture-recording.js). RECORDING_FLAGS passes more flags, such as --encode.
ASPECT ?= 16x9
FPS ?= 30
RECORDING_PORT ?= 4179
RECORDING_FLAGS ?=
recording: build
	@set -eu; \
	case "$(ASPECT)" in 16x9|4x5) ;; *) echo "recording: ASPECT is 16x9 or 4x5" >&2; exit 2 ;; esac; \
	id=$$(python3 -I -c "import json, sys; print(json.load(open(sys.argv[1], encoding='utf-8'))[0]['id'])" apps/web/dist/products/catalog.json); \
	(cd apps/web && exec npx vite preview --port $(RECORDING_PORT) --strictPort >/dev/null 2>&1) & \
	server=$$!; \
	trap 'kill $$server 2>/dev/null || true' EXIT; \
	for attempt in $$(seq 1 60); do curl -fs -o /dev/null http://localhost:$(RECORDING_PORT)/ && break; sleep 0.5; done; \
	node apps/web/scripts/capture-recording.js --url http://localhost:$(RECORDING_PORT)/items/$$id/ --aspect $(ASPECT) --fps $(FPS) --out recording/$(ASPECT) $(RECORDING_FLAGS); \
	echo "recording: the frames are in recording/$(ASPECT)/, and the server has stopped"

# Proof on a clean checkout, for local use only: CI already runs every job on a clean runner. The export
# is HEAD (git archive), plus modified tracked files and new non-ignored files in this working tree.
# Untracked files are listed because a fresh clone does not have them until they are committed.
# The working tree and the repository are not changed. The temporary copy is removed unless
# CLEAN_CLONE_KEEP=1; failed check logs are retained automatically. The checks are the ones CI
# runs; `make install` runs from the lockfiles, and the caches are the usual npm and uv caches.
CLEAN_CLONE_STEPS := install lint typecheck test validate-data data-check build size
clean-clone-check:
	@set -u; \
	root="$(CURDIR)"; \
	tmp=$$(mktemp -d "$${TMPDIR:-/tmp}/scv-clean-clone.XXXXXX"); \
	logs="$$tmp.logs"; mkdir -p "$$logs"; \
	cleanup() { \
		if [ "$${CLEAN_CLONE_KEEP:-}" = 1 ]; then echo "clean-clone-check: kept $$tmp and $$logs"; \
		elif [ "$${failed:-0}" != 0 ]; then rm -rf "$$tmp"; echo "clean-clone-check: failed step logs retained at $$logs"; \
		else rm -rf "$$tmp" "$$logs"; fi; \
	}; \
	trap cleanup EXIT; \
	echo "clean-clone-check: exporting HEAD to $$tmp"; \
	git -C "$$root" archive HEAD | tar -x -C "$$tmp" || exit 1; \
	overlaid=0; \
	for f in $$(git -C "$$root" ls-files -m -o --exclude-standard); do \
		if [ -f "$$root/$$f" ]; then mkdir -p "$$(dirname "$$tmp/$$f")" && cp "$$root/$$f" "$$tmp/$$f" && overlaid=$$((overlaid + 1)); else rm -f "$$tmp/$$f"; fi; \
	done; \
	echo "clean-clone-check: copied $$overlaid file(s) that differ from HEAD or are not committed yet"; \
	untracked=$$(git -C "$$root" ls-files -o --exclude-standard); \
	if [ -n "$$untracked" ]; then echo "clean-clone-check: of these, not in HEAD (a fresh clone will not have them until they are committed):"; echo "$$untracked" | sed 's/^/  /'; fi; \
	git -C "$$tmp" init -q; \
	results=""; failed=0; \
	for step in $(CLEAN_CLONE_STEPS); do \
		start=$$(date +%s); \
		if env -u SCV_BASE -u SCV_SITE_ORIGIN -u SCV_SHARE_IMAGES $(MAKE) -k -C "$$tmp" "$$step" >"$$logs/$$step.log" 2>&1; then \
			results="$$results\n  $$step: ok ($$(( $$(date +%s) - start ))s)"; \
		else \
			results="$$results\n  $$step: FAILED ($$(( $$(date +%s) - start ))s)"; \
			echo "clean-clone-check: last lines of the failed step $$step:"; tail -n 25 "$$logs/$$step.log"; \
			failed=$$((failed + 1)); \
		fi; \
	done; \
	printf 'clean-clone-check: results%b\n' "$$results"; \
	if [ "$$failed" != 0 ]; then echo "clean-clone-check: $$failed step(s) failed on the clean copy"; exit 1; fi; \
	echo "clean-clone-check: every step passed on the clean copy"

ci: lint typecheck test validate-data data-check build size e2e visual lighthouse
