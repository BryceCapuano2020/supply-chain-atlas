import { readFileSync } from 'node:fs';

import { catalogEntryOf } from '../src/test/fixtures/catalog';

import type { CatalogEntry, IndexEntry } from '../src/contract/schema';
import type { Bundle } from '../src/contract/types';
import type { Page } from '@playwright/test';

/** A fictional item from the test fixtures. Its drawing is made from its bundle's own parts. */
export interface FixtureItem {
  id: string;
  bundle: Bundle;
  drawing: string;
}

function loadFixture(name: string): Bundle {
  return JSON.parse(
    readFileSync(new URL(`../src/test/fixtures/${name}`, import.meta.url), 'utf8'),
  ) as Bundle;
}

/**
 * A flat drawing of a bundle: one rectangle per illustration part, with the part's group id and node id, inside
 * the bundle's own view box. The drawing is only a stand-in, so the stage has parts to show.
 */
export function drawingFor(bundle: Bundle): string {
  const [width, height] = bundle.illustration.view_box;
  const parts = bundle.illustration.parts.map((part, index) => {
    const x = 40 + ((index * 97) % Math.max(1, width - 200));
    const y = 40 + ((index * 61) % Math.max(1, height - 140));
    return `<g id="${part.group_id}" data-node-id="${part.node_id}"><rect x="${x}" y="${y}" width="140" height="70" fill="#dcd6cb" stroke="#24221e"/></g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${parts.join('')}</svg>`;
}

/** The two fictional items: a bike and a kettle, two kinds of object, each its own fixture bundle. */
export const FIXTURE_ITEMS: readonly FixtureItem[] = [
  loadFixture('test-bike.bundle.json'),
  loadFixture('test-kettle.bundle.json'),
].map((bundle) => ({ id: bundle.id, bundle, drawing: drawingFor(bundle) }));

/** The index entry of a bundle, with the same fields the catalog's index carries. */
function indexEntryOf(bundle: Bundle): IndexEntry {
  return {
    id: bundle.id,
    title: bundle.title,
    subtitle: bundle.subtitle,
    number: bundle.number,
    category: bundle.category,
    summary: bundle.summary,
    researched_at: bundle.researched_at,
    revised_at: bundle.revised_at,
  };
}

/**
 * Adds the fictional items to the catalog and the index that the page requests, and serves their bundles and
 * drawings. Real data is read from the site before routing, so navigation cannot dispose an in-flight fixture
 * response while it is being decoded. The real item is still the one the build made. Requests
 * that a test makes with `page.request` are not routed; read a fictional bundle from `FIXTURE_ITEMS` instead.
 */
export async function serveFixtureItems(page: Page): Promise<void> {
  async function readSiteJson<T>(path: string): Promise<T> {
    const response = await page.request.get(path);
    try {
      if (!response.ok()) throw new Error(`Fixture setup: ${path} returned ${response.status()}`);
      return (await response.json()) as T;
    } finally {
      await response.dispose();
    }
  }
  const [catalog, index] = await Promise.all([
    readSiteJson<CatalogEntry[]>('products/catalog.json'),
    readSiteJson<IndexEntry[]>('products/index.json'),
  ]);
  await page.route(/\/products\/catalog\.json$/, async (route) => {
    const real = catalog;
    const extra = FIXTURE_ITEMS.map((item) => catalogEntryOf(item.bundle)).filter(
      (entry) => !real.some((existing) => existing.id === entry.id),
    );
    await route.fulfill({ json: [...real, ...extra] });
  });
  await page.route(/\/products\/index\.json$/, async (route) => {
    const real = index;
    const extra = FIXTURE_ITEMS.map((item) => indexEntryOf(item.bundle)).filter(
      (entry) => !real.some((existing) => existing.id === entry.id),
    );
    await route.fulfill({ json: [...real, ...extra] });
  });
  for (const item of FIXTURE_ITEMS) {
    await page.route(new RegExp(`/products/${item.id}/bundle\\.json$`), (route) =>
      route.fulfill({ json: item.bundle }),
    );
    await page.route(new RegExp(`/products/${item.id}/[^/]+\\.svg$`), (route) =>
      route.fulfill({ body: item.drawing, contentType: 'image/svg+xml' }),
    );
  }
}

/** Every catalog id the build made, in number order, read from the built catalog. */
export function builtCatalogIds(): string[] {
  const catalog = JSON.parse(
    readFileSync(new URL('../public/products/catalog.json', import.meta.url), 'utf8'),
  ) as CatalogEntry[];
  return [...catalog].sort((a, b) => (a.number ?? 0) - (b.number ?? 0)).map((entry) => entry.id);
}
