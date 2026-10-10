import { ID_PATTERN } from '../contract/schema';

/**
 * The site's routes. The catalog is the root. Each item is `items/<id>/`, a real page that the build
 * writes for every item, so a link shared on its own carries that item's title and share image. The
 * old `?product=<id>` form is still read, and it is replaced by the item's address. `raw` is the id as the
 * address wrote it: an encoded or differently cased address is redirected to the item's canonical one.
 */
export type Route =
  | { kind: 'catalog' }
  | { kind: 'item'; id: string; raw: string }
  | { kind: 'legacy'; id: string }
  | { kind: 'notFound' };

const ITEM_PATH = /^items\/([^/]+)\/?(?:index\.html)?$/;
const CATALOG_PATHS = new Set(['', 'index.html']);

/** The base path with a trailing slash, as Vite's `import.meta.env.BASE_URL` gives it. */
export function withTrailingSlash(base: string): string {
  return base.endsWith('/') ? base : `${base}/`;
}

/** The path below the base path, or null when the URL is outside the site. */
export function relativePath(pathname: string, base: string): string | null {
  const root = withTrailingSlash(base);
  if (pathname === root.slice(0, -1)) {
    return '';
  }
  return pathname.startsWith(root) ? pathname.slice(root.length) : null;
}

export function catalogHref(base: string): string {
  return withTrailingSlash(base);
}

export function itemHref(base: string, id: string): string {
  return `${withTrailingSlash(base)}items/${encodeURIComponent(id)}/`;
}

/** The item's bundle, the data behind its page, as plain JSON. */
export function itemDataHref(base: string, id: string): string {
  return `${withTrailingSlash(base)}products/${encodeURIComponent(id)}/bundle.json`;
}

/** The id a `?product=` link names, when it is a valid id. */
function legacyProductId(search: string): string | null {
  const id = new URLSearchParams(search).get('product');
  return id !== null && ID_PATTERN.test(id) ? id : null;
}

export function resolveRoute(pathname: string, search: string, base: string): Route {
  const rel = relativePath(pathname, base);
  if (rel === null) {
    return { kind: 'notFound' };
  }
  if (CATALOG_PATHS.has(rel)) {
    const legacy = legacyProductId(search);
    return legacy === null ? { kind: 'catalog' } : { kind: 'legacy', id: legacy };
  }
  const match = ITEM_PATH.exec(rel);
  const raw = match?.[1];
  if (raw === undefined) {
    return { kind: 'notFound' };
  }
  let id: string;
  try {
    id = decodeURIComponent(raw);
  } catch {
    return { kind: 'notFound' };
  }
  return ID_PATTERN.test(id) ? { kind: 'item', id, raw } : { kind: 'notFound' };
}

/** Where a legacy `?product=` address moves: the item's page, keeping the record flag and the hash. */
export function legacyTarget(base: string, id: string, search: string, hash: string): string {
  const params = new URLSearchParams(search);
  params.delete('product');
  const query = params.toString();
  return `${itemHref(base, id)}${query === '' ? '' : `?${query}`}${hash}`;
}

/**
 * The address an item is served at when the one on show is not its canonical form: an encoded segment
 * (`%61lpha`), or an id that differs only in case from a catalog id (`Alpha`). Returns null for the canonical form.
 */
export function canonicalItemTarget(
  route: Extract<Route, { kind: 'item' }>,
  catalogIds: readonly string[],
  base: string,
  search: string,
  hash: string,
): string | null {
  const suffix = `${search}${hash}`;
  if (catalogIds.includes(route.id)) {
    return route.raw === encodeURIComponent(route.id)
      ? null
      : `${itemHref(base, route.id)}${suffix}`;
  }
  const lower = route.id.toLowerCase();
  const match = catalogIds.find((id) => id.toLowerCase() === lower);
  return match === undefined ? null : `${itemHref(base, match)}${suffix}`;
}
