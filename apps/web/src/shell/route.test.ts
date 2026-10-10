import { describe, expect, it } from 'vitest';

import {
  canonicalItemTarget,
  catalogHref,
  itemDataHref,
  itemHref,
  legacyTarget,
  relativePath,
  resolveRoute,
} from './route';

import type { Route } from './route';

describe('resolveRoute', () => {
  it('sends the site root to the catalog', () => {
    expect(resolveRoute('/', '', '/')).toEqual({ kind: 'catalog' });
    expect(resolveRoute('/index.html', '', '/')).toEqual({ kind: 'catalog' });
  });

  it('reads an item address with or without its trailing slash and index file', () => {
    expect(resolveRoute('/items/test-bike/', '', '/')).toEqual({
      kind: 'item',
      id: 'test-bike',
      raw: 'test-bike',
    });
    expect(resolveRoute('/items/test-bike', '', '/')).toEqual({
      kind: 'item',
      id: 'test-bike',
      raw: 'test-bike',
    });
    expect(resolveRoute('/items/test-bike/index.html', '', '/')).toEqual({
      kind: 'item',
      id: 'test-bike',
      raw: 'test-bike',
    });
  });

  it('treats an unknown or malformed item id as not found', () => {
    expect(resolveRoute('/items/no%20such/', '', '/')).toEqual({ kind: 'notFound' });
    expect(resolveRoute('/items/%E0%A4%A/', '', '/')).toEqual({ kind: 'notFound' });
    expect(resolveRoute('/items/a/b/', '', '/')).toEqual({ kind: 'notFound' });
    expect(resolveRoute('/elsewhere/', '', '/')).toEqual({ kind: 'notFound' });
  });

  it('redirects the old ?product= form to the item, and ignores an invalid id', () => {
    expect(resolveRoute('/', '?product=test-bike', '/')).toEqual({
      kind: 'legacy',
      id: 'test-bike',
    });
    expect(resolveRoute('/', '?product=bad%20id', '/')).toEqual({ kind: 'catalog' });
  });

  it('works under a base path, and rejects paths outside it', () => {
    expect(resolveRoute('/atlas-test/', '', '/atlas-test/')).toEqual({ kind: 'catalog' });
    expect(resolveRoute('/atlas-test', '', '/atlas-test/')).toEqual({ kind: 'catalog' });
    expect(resolveRoute('/atlas-test/items/test-bike/', '', '/atlas-test/')).toEqual({
      kind: 'item',
      id: 'test-bike',
      raw: 'test-bike',
    });
    expect(resolveRoute('/items/test-bike/', '', '/atlas-test/')).toEqual({ kind: 'notFound' });
  });
});

describe('addresses', () => {
  it('builds the catalog, item and data addresses under the base path', () => {
    expect(catalogHref('/')).toBe('/');
    expect(catalogHref('/atlas-test')).toBe('/atlas-test/');
    expect(itemHref('/atlas-test/', 'test-bike')).toBe('/atlas-test/items/test-bike/');
    expect(itemDataHref('/', 'test-bike')).toBe('/products/test-bike/bundle.json');
  });

  it('reports the path below the base, or null outside the site', () => {
    expect(relativePath('/atlas-test/items/x/', '/atlas-test/')).toBe('items/x/');
    expect(relativePath('/other/', '/atlas-test/')).toBeNull();
  });

  it('keeps the record flag and the hash when a legacy address moves', () => {
    expect(legacyTarget('/', 'test-bike', '?product=test-bike&record=1', '#step=intro')).toBe(
      '/items/test-bike/?record=1#step=intro',
    );
    expect(legacyTarget('/', 'test-bike', '?product=test-bike', '')).toBe('/items/test-bike/');
  });
});

/** The item route of an address; the test fails when the address is not an item. */
function itemRoute(pathname: string): Extract<Route, { kind: 'item' }> {
  const route = resolveRoute(pathname, '', '/');
  if (route.kind !== 'item') {
    throw new Error(`${pathname} is not an item address`);
  }
  return route;
}

describe('canonicalItemTarget', () => {
  const ids = ['test-bike', 'test-kettle'];

  it('leaves the canonical address alone', () => {
    expect(canonicalItemTarget(itemRoute('/items/test-bike/'), ids, '/', '', '')).toBeNull();
  });

  it('moves an encoded id to its canonical address, keeping the query and the hash', () => {
    expect(
      canonicalItemTarget(itemRoute('/items/%74est-bike/'), ids, '/', '?record=1', '#step=intro'),
    ).toBe('/items/test-bike/?record=1#step=intro');
  });

  it('moves an id that differs only in case to the catalog id', () => {
    expect(canonicalItemTarget(itemRoute('/items/TEST-KETTLE/'), ids, '/', '', '')).toBe(
      '/items/test-kettle/',
    );
  });

  it('leaves an id the catalog does not have alone, so the page is not found', () => {
    expect(canonicalItemTarget(itemRoute('/items/no-such-study/'), ids, '/', '', '')).toBeNull();
  });
});
