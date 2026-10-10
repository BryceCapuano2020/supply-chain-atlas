# Local entry points. Every CI job runs one of these targets, so CI and local runs cannot drift.
# `make ci` is the full gate, in the order CI runs it. Prerequisites: Node 22, uv, make, python3 (3.11+),
# and actionlint for `lint-actions` (brew install actionlint).
SHELL := /bin/sh
.DEFAULT_GOAL := help

PY_PROJECT := packages/validator
TEST_FIXTURE := apps/web/src/test/fixtures/test-bike.bundle.json

# Bundle size budgets in KiB of gzipped JavaScript (see docs/CONTRIBUTING.md). Measured on the working tree
# with `make build size`: entry 92.12 KiB, total 660.82 KiB (the globe is a lazy 568.70 KiB chunk).
ENTRY_BUDGET_KB ?= 130
TOTAL_BUDGET_KB ?= 900

.PHONY: help install install-web install-py dev hooks browsers \
	lint lint-web lint-py lint-actions \
	typecheck typecheck-web typecheck-py \
	test test-web test-py coverage-py \
	validate-data data-check build size e2e e2e-run ci

help:
	@echo "make install       install web and validator dependencies (npm install scripts off)"
	@echo "make ci            every check CI runs, in CI order"
	@echo "make lint          lint-web lint-py lint-actions"
	@echo "make typecheck     typecheck-web typecheck-py"
	@echo "make test          test-web test-py"
	@echo "make validate-data integrity gate on every bundle, plus the product folder check"
	@echo "make data-check    bundle and illustration rebuilt in memory, compared with the committed files"
	@echo "make build         production build of apps/web (dist is served by e2e)"
	@echo "make size          bundle-size budget check, run after build"
	@echo "make e2e           build, then Playwright against vite preview"
	@echo "make browsers      install Chromium for Playwright (explicit, not run by npm ci)"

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

lint: lint-web lint-py lint-actions

lint-web:
	npm run format:check
	npm run lint

lint-py:
	cd $(PY_PROJECT) && uv run ruff check
	cd $(PY_PROJECT) && uv run ruff format --check
	uv run --project $(PY_PROJECT) ruff check --config $(PY_PROJECT)/pyproject.toml scripts
	uv run --project $(PY_PROJECT) ruff format --check --config $(PY_PROJECT)/pyproject.toml scripts

lint-actions:
	@command -v actionlint >/dev/null 2>&1 || { echo "actionlint not found: brew install actionlint" >&2; exit 1; }
	actionlint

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
		uv run --project $(PY_PROJECT) python -m scv_validator "$$bundle"; \
	done
	uv run --project $(PY_PROJECT) python scripts/check_products.py
	@if [ -f $(TEST_FIXTURE) ]; then \
		echo "validate-data: gate on web test fixture $(TEST_FIXTURE)"; \
		uv run --project $(PY_PROJECT) python -m scv_validator $(TEST_FIXTURE); \
	fi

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

e2e-run:
	npm run e2e

ci: lint typecheck test validate-data data-check build size e2e
