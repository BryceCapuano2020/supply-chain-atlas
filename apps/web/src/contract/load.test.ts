import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BundleLoadError, loadBundle, loadIndex } from './load';
import { testBikeBundle } from '../test/fixtures/bundle';

const indexBody = [{ id: 'test-bike', title: 'Test Bike', subtitle: 'Fixture' }];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('loaders', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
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

    it('throws not_found on a 404', async () => {
      fetchMock.mockResolvedValueOnce(new Response('missing', { status: 404 }));

      const error = await loadIndex('/').catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(BundleLoadError);
      expect(error).toMatchObject({ kind: 'not_found', url: '/products/index.json' });
    });

    it('throws network on a server error', async () => {
      fetchMock.mockResolvedValueOnce(new Response('oops', { status: 500 }));

      await expect(loadIndex('/')).rejects.toMatchObject({ kind: 'network' });
    });

    it('throws network when fetch itself rejects', async () => {
      fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));

      const error = await loadIndex('/').catch((caught: unknown) => caught);
      expect(error).toMatchObject({ kind: 'network' });
      expect((error as BundleLoadError).cause).toBeInstanceOf(TypeError);
    });

    it('throws invalid when the body is not JSON', async () => {
      fetchMock.mockResolvedValueOnce(new Response('<!doctype html>', { status: 200 }));

      await expect(loadIndex('/')).rejects.toMatchObject({ kind: 'invalid' });
    });

    it('throws invalid when the JSON has the wrong shape', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ products: [] }));

      const error = await loadIndex('/').catch((caught: unknown) => caught);
      expect(error).toMatchObject({ kind: 'invalid' });
      expect((error as Error).message).toMatch(/products\/index\.json|Invalid data/);
    });
  });

  describe('loadBundle', () => {
    it('fetches the bundle for an id and returns it parsed', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse(testBikeBundle));

      await expect(loadBundle('/', 'test-bike')).resolves.toEqual(testBikeBundle);
      expect(fetchMock).toHaveBeenCalledWith('/products/test-bike/bundle.json');
    });

    it('encodes the id in the path', async () => {
      fetchMock.mockResolvedValueOnce(new Response('missing', { status: 404 }));

      await expect(loadBundle('/', 'a/b')).rejects.toMatchObject({ kind: 'not_found' });
      expect(fetchMock).toHaveBeenCalledWith('/products/a%2Fb/bundle.json');
    });

    it('throws not_found on a 404', async () => {
      fetchMock.mockResolvedValueOnce(new Response('missing', { status: 404 }));

      await expect(loadBundle('/', 'test-bike')).rejects.toMatchObject({ kind: 'not_found' });
    });

    it('throws network when fetch rejects', async () => {
      fetchMock.mockRejectedValueOnce(new TypeError('offline'));

      await expect(loadBundle('/', 'test-bike')).rejects.toMatchObject({ kind: 'network' });
    });

    it('throws invalid when the body is not JSON', async () => {
      fetchMock.mockResolvedValueOnce(new Response('{not json', { status: 200 }));

      await expect(loadBundle('/', 'test-bike')).rejects.toMatchObject({ kind: 'invalid' });
    });

    it('throws invalid when the shape fails the schema, with the failing path in the message', async () => {
      const broken = { ...testBikeBundle, schema_version: '1.0' };
      fetchMock.mockResolvedValueOnce(jsonResponse(broken));

      const error = await loadBundle('/', 'test-bike').catch((caught: unknown) => caught);
      expect(error).toMatchObject({ kind: 'invalid' });
      expect((error as Error).message).toContain('schema_version');
    });

    it('throws invalid when the bundle id does not match the requested id', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse(testBikeBundle));

      const error = await loadBundle('/', 'other-bike').catch((caught: unknown) => caught);
      expect(error).toMatchObject({ kind: 'invalid' });
      expect((error as Error).message).toContain('expected "other-bike"');
    });
  });
});
