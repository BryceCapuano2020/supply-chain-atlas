import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BundleLoadError, loadCatalog } from './load';
import { parseCatalog } from './schema';

import type { CatalogEntry } from './schema';

/** Catalog entries as scripts/sync_products.py writes them: the bike and the kettle fixtures. */
const bikeEntry: CatalogEntry = {
  id: 'test-bike',
  title: 'Test Bike',
  subtitle: 'A fictional bicycle used only as a test fixture',
  schema_version: '2.1',
  number: 99,
  category: 'Fictional test object',
  summary: 'A fictional bicycle used only as a test fixture, with one frame and one wheelset.',
  researched_at: '2026-01-20T09:00:00Z',
  revised_at: '2026-01-21T09:00:00Z',
  counts: { parts: 2, sources: 2, cited: 4, probable: 3, open_questions: 0, places: 3 },
  hero_labels: ['Frame', 'Wheelset'],
  illustration_path: 'test-bike/illustration.svg',
};

const kettleEntry: CatalogEntry = {
  ...bikeEntry,
  id: 'test-kettle',
  title: 'Test Kettle',
  number: 98,
  category: 'Electric kettle',
  hero_labels: ['Heating element', 'Body'],
  illustration_path: 'test-kettle/illustration.svg',
};

const legacyEntry: CatalogEntry = {
  id: 'old-item',
  title: 'Old Item',
  subtitle: 'Written before schema 2.1',
  schema_version: '2.0',
  researched_at: '2026-01-02T09:00:00Z',
  counts: { parts: 1, sources: 1, cited: 1, probable: 0, open_questions: 0, places: 0 },
  hero_labels: ['Part'],
  illustration_path: 'old-item/illustration.svg',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('parseCatalog', () => {
  it('accepts entries for a 2.1 item and a 2.0 item, whose catalog fields are absent', () => {
    expect(parseCatalog([kettleEntry, bikeEntry, legacyEntry]).map((entry) => entry.id)).toEqual([
      'test-kettle',
      'test-bike',
      'old-item',
    ]);
  });

  it('accepts an empty catalogue', () => {
    expect(parseCatalog([])).toEqual([]);
  });

  it('refuses two items with the same catalog number', () => {
    expect(() => parseCatalog([bikeEntry, { ...kettleEntry, number: 99 }])).toThrow(
      'catalog number 99 is used twice',
    );
  });

  it('refuses two items with the same id', () => {
    expect(() => parseCatalog([bikeEntry, bikeEntry])).toThrow('duplicate id "test-bike"');
  });

  it('refuses an illustration path that is not a product folder and a bare file', () => {
    for (const illustration_path of ['../secret.svg', 'test-bike/sub/x.svg', 'test-bike']) {
      expect(() => parseCatalog([{ ...bikeEntry, illustration_path }])).toThrow(
        'a product id, a slash and a bare file name',
      );
    }
  });

  it('refuses a negative count and an unknown key', () => {
    expect(() =>
      parseCatalog([{ ...bikeEntry, counts: { ...bikeEntry.counts, parts: -1 } }]),
    ).toThrow();
    expect(() => parseCatalog([{ ...bikeEntry, extra: true }])).toThrow();
  });

  it('refuses a top level that is not an array', () => {
    expect(() => parseCatalog({ items: [] })).toThrow();
  });
});

describe('loadCatalog', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetches products/catalog.json under the base URL and returns the entries', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([bikeEntry, kettleEntry]));
    await expect(loadCatalog('/')).resolves.toEqual([bikeEntry, kettleEntry]);
    expect(fetchMock).toHaveBeenCalledWith('/products/catalog.json');
  });

  it('keeps a sub-path base', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([]));
    await loadCatalog('/atlas');
    expect(fetchMock).toHaveBeenCalledWith('/atlas/products/catalog.json');
  });

  it('passes the abort signal through', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([]));
    const controller = new AbortController();
    await loadCatalog('/', controller.signal);
    expect(fetchMock).toHaveBeenCalledWith('/products/catalog.json', {
      signal: controller.signal,
    });
  });

  it('reports a missing catalogue as not_found, because the static host answers with its page', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('<!doctype html>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
    );
    await expect(loadCatalog('/')).rejects.toMatchObject({ kind: 'not_found' });
  });

  it('reports a catalogue that breaks the schema as invalid, with the URL', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([{ ...bikeEntry, number: 0 }]));
    const error: unknown = await loadCatalog('/').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(BundleLoadError);
    expect(error).toMatchObject({ kind: 'invalid', url: '/products/catalog.json' });
  });

  it('reports a server error with its status', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 500));
    await expect(loadCatalog('/')).rejects.toMatchObject({ kind: 'server', status: 500 });
  });
});
