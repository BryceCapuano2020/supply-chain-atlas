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
# Extra flags for the integrity gate. The scheduled revalidation sets --strict (see revalidate.yml).
VALIDATOR_FLAGS ?=
# Lighthouse CI, pinned here and in CONTRIBUTING.md. Run through npx, so it is not a dependency.
LHCI_VERSION := 0.15.1

# Bundle size budgets, in KiB of gzipped JavaScript. `make size` prints the sizes it measures; the
# budgets and when to raise them are in docs/CONTRIBUTING.md. Set from the build of 2026-10-10 (entry
# 105.74 KiB, total 386.06 KiB), about 15 percent above it.
ENTRY_BUDGET_KB ?= 122
TOTAL_BUDGET_KB ?= 444

.PHONY: help install install-web install-py dev hooks browsers \
	lint lint-web lint-py lint-actions lint-hooks lint-docs \
	typecheck typecheck-web typecheck-py \
	test test-web test-py coverage-py \
	validate-data data-check new-product build size e2e e2e-run visual visual-update lighthouse ci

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
	@echo "make data-check    bundle and illustration rebuilt in memory, compared with the committed files"
	@echo "make new-product   scaffold research/ID/ for a new item: ID= NUMBER= TITLE=\"...\" CATEGORY=\"...\" (no findings, no bundle)"
	@echo "make build         production build of apps/web (dist is served by e2e)"
	@echo "make size          bundle-size budget check, run after build"
	@echo "make e2e           build, then Playwright (e2e-run on the built dist)"
	@echo "make e2e-run       Playwright alone; E2E_PORT and E2E_SUB_PATH_PORT choose the ports"
	@echo "make visual        the visual-regression suite, in the pinned Playwright image when Docker runs"
	@echo "make visual-update the same suite, writing new baselines (review every changed image first)"
	@echo "make lighthouse    Lighthouse CI on the existing apps/web/dist (budgets in apps/web/lighthouserc.json)"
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
data-check:
	python3 scripts/merge_findings.py --check
	python3 scripts/illustrations/xlab_rs7.py --check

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
		image="mcr.microsoft.com/playwright:v$$version-jammy"; \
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

# Lighthouse CI on apps/web/dist, which must exist (make build). It serves the dist itself, audits the
# catalog and the first item, and asserts the budgets in apps/web/lighthouserc.json. Reports go to
# lighthouse-report/. Chrome is found by chrome-launcher, or taken from CHROME_PATH.
lighthouse:
	@test -f apps/web/dist/index.html || { echo "lighthouse: apps/web/dist is missing; run make build first" >&2; exit 1; }
	npx --yes @lhci/cli@$(LHCI_VERSION) autorun --config=apps/web/lighthouserc.json

ci: lint typecheck test validate-data data-check build size e2e lighthouse
