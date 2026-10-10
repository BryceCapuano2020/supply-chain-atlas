# Local entry points. CI runs the same commands (.github/workflows/ci.yml).
SHELL := /bin/sh
.PHONY: install lint typecheck test validate-data build e2e ci dev hooks

install:
	npm ci
	uv sync --project packages/validator --locked

lint:
	npm run format:check
	npm run lint
	cd packages/validator && uv run ruff check
	cd packages/validator && uv run ruff format --check

typecheck:
	npm run typecheck
	cd packages/validator && uv run mypy

test:
	npm run test
	cd packages/validator && uv run pytest

validate-data:
	set -e; for bundle in data/products/*/bundle.json; do \
		[ -f "$$bundle" ] || { echo "No bundles found at data/products/*/bundle.json" >&2; exit 1; }; \
		uv run --project packages/validator python -m scv_validator "$$bundle"; \
	done
	python3 scripts/check_products.py

build:
	npm run build

e2e:
	npm run e2e

ci: lint typecheck test build validate-data e2e

dev:
	npm run dev

hooks:
	git config core.hooksPath .githooks
	chmod +x .githooks/pre-commit .githooks/pre-push
