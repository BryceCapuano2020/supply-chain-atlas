import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';

import {
  BundleLoadError,
  isValidProductId,
  loadBundle,
  loadIndex,
  loadRegistryIndex,
} from './load';

const indexBody = [{ id: 'test-bike', title: 'Test Bike', subtitle: 'Fixture' }];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function htmlResponse(status = 200): Response {
  return new Response('<!doctype html><title>App</title>', {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error('expected the promise to reject');
    },
    (caught: unknown) => caught,
  );
}

describe('isValidProductId', () => {
  it('accepts ids that match the gate pattern', () => {
    for (const id of ['xlab-rs7', 'a', 'A_b-9', 'x'.repeat(128)]) {
      expect({ id, valid: isValidProductId(id) }).toEqual({ id, valid: true });
    }
  });

  it('rejects empty ids, paths, spaces, leading punctuation and ids over 128 characters', () => {
    for (const id of [
      '',
      '..',
      'a/b',
      'a\\b',
      'bad id',
      '-leading',
      '_leading',
      'a"]',
      'x'.repeat(129),
    ]) {
      expect({ id, valid: isValidProductId(id) }).toEqual({ id, valid: false });
    }
  });
});

describe('loaders', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('loadRegistryIndex', () => {
    it('fetches products/registry-index.json under the base URL and checks its shape', async () => {
      fetchMock.mockResolvedValueOnce(
        jsonResponse({ makers: { 'mk-test-maker': ['test-bike'] }, places: {} }),
      );
      await expect(loadRegistryIndex('/atlas/')).resolves.toEqual({
        makers: { 'mk-test-maker': ['test-bike'] },
        places: {},
      });
      expect(fetchMock).toHaveBeenCalledWith('/atlas/products/registry-index.json');
    });

    it('refuses an index whose maker id is not a maker id', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ makers: { xds: [] }, places: {} }));
      await expect(loadRegistryIndex('/')).rejects.toMatchObject({ kind: 'invalid' });
    });
  });

  describe('loadIndex', () => {
    it('fetches products/index.json under the base URL and returns entries', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse(indexBody));

      await expect(loadIndex('/')).resolves.toEqual(indexBody);
      expect(fetchMock).toHaveBeenCalledWith('/products/index.json');
    });

    it('keeps a sub-path base when joining the product URL', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse(indexBody));

      await loadIndex('/atlas/');
      expect(fetchMock).toHaveBeenCalledWith('/atlas/products/index.json');
    });

    it('adds the missing slash to a base without a trailing slash', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse(indexBody));

      await loadIndex('/atlas');
      expect(fetchMock).toHaveBeenCalledWith('/atlas/products/index.json');
    });

    it('throws not_found on a 404 and keeps the status', async () => {
      fetchMock.mockResolvedValueOnce(new Response('missing', { status: 404 }));

      const error = await rejectionOf(loadIndex('/'));
      expect(error).toBeInstanceOf(BundleLoadError);
      expect(error).toMatchObject({ kind: 'not_found', url: '/products/index.json', status: 404 });
    });

    it('throws server with the status code on a 500', async () => {
      fetchMock.mockResolvedValueOnce(new Response('oops', { status: 500 }));

      await expect(loadIndex('/')).rejects.toMatchObject({ kind: 'server', status: 500 });
    });

    it('throws server on a 403, not network', async () => {
      fetchMock.mockResolvedValueOnce(new Response('forbidden', { status: 403 }));

      const error = await rejectionOf(loadIndex('/'));
      expect(error).toMatchObject({ kind: 'server', status: 403 });
      expect((error as BundleLoadError).message).toContain('(403)');
    });

    it('throws network when fetch itself rejects', async () => {
      fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));

      const error = await rejectionOf(loadIndex('/'));
      expect(error).toMatchObject({ kind: 'network' });
      expect((error as BundleLoadError).cause).toBeInstanceOf(TypeError);
    });

    it('throws not_found for a 200 HTML page, the static-host fallback for a missing file', async () => {
      fetchMock.mockResolvedValueOnce(htmlResponse());

      await expect(loadIndex('/')).rejects.toMatchObject({ kind: 'not_found' });
    });

    it('throws not_found for a 200 with no JSON content type', async () => {
      fetchMock.mockResolvedValueOnce(new Response('[]', { status: 200 }));

      await expect(loadIndex('/')).rejects.toMatchObject({ kind: 'not_found' });
    });

    it('accepts a +json media type and a charset parameter', async () => {
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify(indexBody), {
          status: 200,
          headers: { 'Content-Type': 'Application/Vnd.Api+JSON; charset=utf-8' },
        }),
      );

      await expect(loadIndex('/')).resolves.toEqual(indexBody);
    });

    it('throws invalid when a JSON response is not valid JSON', async () => {
      fetchMock.mockResolvedValueOnce(
        new Response('{not json', { status: 200, headers: { 'Content-Type': 'application/json' } }),
      );

      await expect(loadIndex('/')).rejects.toMatchObject({ kind: 'invalid' });
    });

    it('throws invalid when the JSON has the wrong shape', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ products: [] }));

      const error = await rejectionOf(loadIndex('/'));
      expect(error).toMatchObject({ kind: 'invalid' });
      expect((error as Error).message).toMatch(/products\/index\.json|Invalid data/);
    });

    it('passes the abort signal to fetch', async () => {
      const controller = new AbortController();
      fetchMock.mockResolvedValueOnce(jsonResponse(indexBody));

      await loadIndex('/', controller.signal);
      expect(fetchMock).toHaveBeenCalledWith('/products/index.json', {
        signal: controller.signal,
      });
    });

    it('rethrows an abort unchanged, without wrapping it as a network error', async () => {
      const abort = new DOMException('The operation was aborted.', 'AbortError');
      fetchMock.mockRejectedValueOnce(abort);

      const error = await rejectionOf(loadIndex('/'));
      expect(error).toBe(abort);
      expect(error).not.toBeInstanceOf(BundleLoadError);
    });
  });

  describe('loadBundle', () => {
    it('fetches the bundle for an id, checks it and returns it', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse(testBikeBundle));

      await expect(loadBundle('/', 'test-bike')).resolves.toEqual(testBikeBundle);
      expect(fetchMock).toHaveBeenCalledWith('/products/test-bike/bundle.json');
    });

    it('does not request an id that is not a valid product id', async () => {
      for (const id of ['', '..', 'a/b', 'bad id']) {
        const error = await rejectionOf(loadBundle('/', id));
        expect({ id, kind: error instanceof BundleLoadError ? error.kind : undefined }).toEqual({
          id,
          kind: 'not_found',
        });
      }
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('throws not_found on a 404', async () => {
      fetchMock.mockResolvedValueOnce(new Response('missing', { status: 404 }));

      await expect(loadBundle('/', 'test-bike')).rejects.toMatchObject({ kind: 'not_found' });
    });

    it('throws server on a 500, with the status', async () => {
      fetchMock.mockResolvedValueOnce(new Response('oops', { status: 500 }));

      await expect(loadBundle('/', 'test-bike')).rejects.toMatchObject({
        kind: 'server',
        status: 500,
      });
    });

    it('throws network when fetch rejects', async () => {
      fetchMock.mockRejectedValueOnce(new TypeError('offline'));

      await expect(loadBundle('/', 'test-bike')).rejects.toMatchObject({ kind: 'network' });
    });

    it('throws not_found for a 200 HTML page, not invalid', async () => {
      fetchMock.mockResolvedValueOnce(htmlResponse());

      const error = await rejectionOf(loadBundle('/', 'nope'));
      expect(error).toMatchObject({ kind: 'not_found' });
      expect((error as BundleLoadError).message).not.toMatch(/validation|Invalid/);
    });

    it('throws invalid when a JSON response is not valid JSON', async () => {
      fetchMock.mockResolvedValueOnce(
        new Response('{not json', { status: 200, headers: { 'Content-Type': 'application/json' } }),
      );

      await expect(loadBundle('/', 'test-bike')).rejects.toMatchObject({ kind: 'invalid' });
    });

    it('throws invalid when the shape fails the schema, with the failing path in the message', async () => {
      const broken = { ...testBikeBundle, schema_version: '1.0' };
      fetchMock.mockResolvedValueOnce(jsonResponse(broken));

      const error = await rejectionOf(loadBundle('/', 'test-bike'));
      expect(error).toMatchObject({ kind: 'invalid' });
      expect((error as Error).message).toContain('schema_version');
    });

    it('throws invalid when the integrity checks fail, and lists the problems', async () => {
      const broken = {
        ...testBikeBundle,
        edges: [{ ...testBikeBundle.edges[0], source: 'ghost' }, ...testBikeBundle.edges.slice(1)],
      };
      fetchMock.mockResolvedValueOnce(jsonResponse(broken));

      const error = await rejectionOf(loadBundle('/', 'test-bike'));
      expect(error).toMatchObject({ kind: 'invalid' });
      expect((error as Error).message).toContain('edges.0.source: unknown node "ghost"');
    });

    it('throws invalid when the bundle id does not match the requested id', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse(testBikeBundle));

      const error = await rejectionOf(loadBundle('/', 'other-bike'));
      expect(error).toMatchObject({ kind: 'invalid' });
      expect((error as Error).message).toContain('expected "other-bike"');
    });

    it('passes the abort signal to fetch and rethrows an abort unchanged', async () => {
      const controller = new AbortController();
      const abort = new DOMException('aborted', 'AbortError');
      fetchMock.mockRejectedValueOnce(abort);

      const error = await rejectionOf(loadBundle('/', 'test-bike', controller.signal));
      expect(fetchMock).toHaveBeenCalledWith('/products/test-bike/bundle.json', {
        signal: controller.signal,
      });
      expect(error).toBe(abort);
    });
  });
});
