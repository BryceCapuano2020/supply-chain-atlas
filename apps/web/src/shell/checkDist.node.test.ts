import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { checkDist, main } from '../../scripts/check-dist.js';
import { pageSet } from '../../scripts/site-pages.js';
import { testBikeEntry, testKettleEntry } from '../test/fixtures/catalog';

import type { CatalogEntry } from '../contract/schema';

const TEMPLATE = `<!doctype html><html><head><meta charset="utf-8" /></head><body><div id="root"></div></body></html>`;
const ORIGIN = 'https://example.org';
const CATALOG: CatalogEntry[] = [testBikeEntry, testKettleEntry];

/** A built site, in memory: the pages the builder writes, the data and the share images. */
function site({ base = '/', origin = ORIGIN, shares = true } = {}): Map<string, string> {
  const files = new Map<string, string>();
  for (const file of pageSet({
    template: TEMPLATE,
    catalog: CATALOG,
    origin,
    base,
    hasShare: () => shares,
  })) {
    files.set(file.path, file.content);
  }
  files.set('products/catalog.json', JSON.stringify(CATALOG));
  for (const entry of CATALOG) {
    files.set(`products/${entry.id}/bundle.json`, '{}');
  }
  return files;
}

function run(
  files: Map<string, string>,
  options: { base?: string; origin?: string; shareImages?: boolean } = {},
) {
  return checkDist({
    readText: (path) => files.get(path) ?? null,
    exists: (path) => files.has(path),
    catalog: CATALOG,
    base: options.base ?? '/',
    origin: options.origin ?? ORIGIN,
    shareImages: options.shareImages ?? true,
  });
}

describe('checkDist', () => {
  it('passes a site built with share images, under the origin', () => {
    const files = site();
    files.set('share/catalog.png', 'png');
    files.set('share/test-bike.png', 'png');
    files.set('share/test-kettle.png', 'png');
    expect(run(files)).toEqual([]);
  });

  it('passes a site under a sub-path with no share images, when the check does not ask for them', () => {
    const files = site({ base: '/atlas/', shares: false });
    expect(run(files, { base: '/atlas/', shareImages: false })).toEqual([]);
  });

  it('reports a missing item page, and a canonical link outside the origin', () => {
    const files = site();
    files.delete('items/test-kettle/index.html');
    expect(run(files)).toContain('items/test-kettle/index.html is missing');

    const wrong = site({ origin: 'http://localhost:4173' });
    const problems = run(wrong);
    expect(
      problems.some((problem) =>
        problem.includes('canonical is http://localhost:4173/items/test-bike/'),
      ),
    ).toBe(true);
    expect(
      problems.some((problem) => problem.includes('expected https://example.org/items/test-bike/')),
    ).toBe(true);
  });

  it('reports a missing share image when the check expects them, and an og:image that names no file', () => {
    const files = site();
    const problems = run(files);
    expect(problems).toContain('share/catalog.png is missing (share images are on)');
    expect(problems.some((problem) => problem.includes('share/test-bike.png is missing'))).toBe(
      true,
    );
    expect(problems.some((problem) => problem.includes('og:image is missing, expected'))).toBe(
      false,
    );
  });

  it('reports a sitemap that lists an extra URL or misses an item, and counts the URLs', () => {
    const files = site();
    files.set(
      'sitemap.xml',
      (files.get('sitemap.xml') ?? '').replace(
        '</urlset>',
        '  <url><loc>https://example.org/items/ghost/</loc></url>\n</urlset>',
      ),
    );
    const extra = run(files);
    expect(
      extra.some((problem) => problem.includes('lists https://example.org/items/ghost/')),
    ).toBe(true);
    expect(extra.some((problem) => problem.includes('lists 4 URL(s), expected 3'))).toBe(true);

    const missing = site();
    missing.set(
      'sitemap.xml',
      (missing.get('sitemap.xml') ?? '').replace(
        /<url><loc>https:\/\/example\.org\/items\/test-kettle\/<\/loc>[^]*?<\/url>\n/,
        '',
      ),
    );
    expect(
      run(missing).some((problem) =>
        problem.includes('does not list https://example.org/items/test-kettle/'),
      ),
    ).toBe(true);
  });

  it('reports a not-found page that is not marked noindex, and a bundle that is missing', () => {
    const files = site();
    files.set('404.html', '<html><head></head></html>');
    files.delete('products/test-bike/bundle.json');
    const problems = run(files);
    expect(problems).toContain('404.html is not marked noindex');
    expect(problems).toContain('products/test-bike/bundle.json is missing');
  });

  it('rejects an origin that carries a path', () => {
    expect(run(site(), { origin: 'https://example.org/atlas' })[0]).toContain('must be an origin');
  });
});

describe('check-dist command line', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  function writeSite(files: Map<string, string>): string {
    const dir = mkdtempSync(join(tmpdir(), 'check-dist-'));
    dirs.push(dir);
    for (const [path, content] of files) {
      const target = join(dir, path);
      mkdirSync(join(target, '..'), { recursive: true });
      writeFileSync(target, content);
    }
    return dir;
  }

  it('exits 0 and says what it checked for a good site', () => {
    const files = site({ shares: false });
    const dir = writeSite(files);
    const out: string[] = [];
    const err: string[] = [];
    const code = main(
      [dir, '/', ORIGIN],
      (line) => out.push(line),
      (line) => err.push(line),
    );
    expect(err).toEqual([]);
    expect(code).toBe(0);
    expect(out.join('\n')).toContain('2 item(s)');
    expect(out.join('\n')).toContain('all checks passed');
  });

  it('exits 1 with one message per problem for a bad site, and 2 for bad arguments', () => {
    const files = site({ shares: false });
    files.delete('sitemap.xml');
    const dir = writeSite(files);
    const err: string[] = [];
    expect(
      main(
        [dir, '/', ORIGIN],
        () => undefined,
        (line) => err.push(line),
      ),
    ).toBe(1);
    expect(err.some((line) => line.includes('sitemap.xml is missing'))).toBe(true);
    expect(
      main(
        ['only-one'],
        () => undefined,
        (line) => err.push(line),
      ),
    ).toBe(2);
    expect(
      main(
        [dir, '/', ORIGIN, '--share-image'],
        () => undefined,
        (line) => err.push(line),
      ),
    ).toBe(2);
  });
});
