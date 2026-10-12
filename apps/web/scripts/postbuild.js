/**
 * Runs after `vite build` (the build npm script). It turns the single-page build into the site's pages:
 *
 *   index.html               the catalog, with its own title, description and share links
 *   items/<id>/index.html    one real page per item, with that item's metadata and JSON-LD
 *   404.html                 served by the host for unknown paths; renders the not-found page
 *   sitemap.xml, robots.txt  the catalog and every item
 *   share/*.png              only when SCV_SHARE_IMAGES=1, rendered by render-share-images.js
 *
 * Environment: SCV_BASE is the base path ("/" or "/repo/"). SCV_SITE_ORIGIN is the site's origin, with no
 * path, for canonical links and the sitemap; when unset, http://localhost:4173 is used and a warning says so.
 * An optional argument names the output folder, relative to apps/web (default `dist`).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderShareImages } from './render-share-images.js';
import { inlineInitialStylesheets } from './inline-stylesheets.js';
import { pageSet } from './site-pages.js';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_ORIGIN = 'http://localhost:4173';
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

function baseFromEnv() {
  const raw = process.env.SCV_BASE ?? '/';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

function originFromEnv() {
  const raw = process.env.SCV_SITE_ORIGIN;
  if (raw === undefined || raw.trim() === '') {
    console.warn(
      `postbuild: SCV_SITE_ORIGIN is not set. Canonical links and sitemap.xml use ${DEFAULT_ORIGIN}.`,
    );
    return DEFAULT_ORIGIN;
  }
  const origin = raw.trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^/\s]+$/.test(origin)) {
    throw new Error(`SCV_SITE_ORIGIN must be an origin such as https://example.org, not "${raw}".`);
  }
  return origin;
}

function loadCatalog(outDir) {
  const file = join(outDir, 'products', 'catalog.json');
  if (!existsSync(file)) {
    throw new Error(`postbuild: ${file} is missing. Run scripts/sync_products.py first.`);
  }
  const catalog = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(catalog)) {
    throw new Error(`postbuild: ${file} must hold a JSON array.`);
  }
  for (const entry of catalog) {
    if (typeof entry?.id !== 'string' || !ID_PATTERN.test(entry.id)) {
      throw new Error(`postbuild: an entry in ${file} has no valid id.`);
    }
  }
  return catalog;
}

async function main() {
  const outDir = resolve(APP_ROOT, process.argv[2] ?? 'dist');
  const base = baseFromEnv();
  const origin = originFromEnv();
  const catalog = loadCatalog(outDir);
  const ids = new Set(catalog.map((entry) => entry.id));
  if (ids.size !== catalog.length) {
    throw new Error('postbuild: two catalog entries share an id.');
  }
  if (catalog.some((entry) => entry.id === 'catalog')) {
    throw new Error('postbuild: the id "catalog" is reserved for the catalog share image.');
  }

  if (process.env.SCV_SHARE_IMAGES === '1') {
    await renderShareImages({ outDir, entries: catalog });
  }
  const hasShare = (name) => existsSync(join(outDir, 'share', `${name}.png`));
  const template = inlineInitialStylesheets(readFileSync(join(outDir, 'index.html'), 'utf8'), {
    assetRoot: outDir,
    base,
  });

  // Every page is built in memory first, so a failure writes nothing.
  const files = pageSet({ template, catalog, origin, base, hasShare });
  for (const file of files) {
    const target = join(outDir, file.path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, file.content);
  }

  console.log(
    `postbuild: wrote index.html, 404.html, sitemap.xml, robots.txt and ${catalog.length} item page(s) to ${outDir} (base ${base}, origin ${origin})`,
  );
}

await main();
