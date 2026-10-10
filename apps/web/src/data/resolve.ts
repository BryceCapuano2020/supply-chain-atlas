import type { Bundle, BundleNode, Claim, Place, Snapshot, Source } from '../contract/types';

/** Lookup maps for one bundle, keyed by id. */
export interface BundleIndex {
  nodes: ReadonlyMap<string, BundleNode>;
  claims: ReadonlyMap<string, Claim>;
  sources: ReadonlyMap<string, Source>;
  snapshots: ReadonlyMap<string, Snapshot>;
  places: ReadonlyMap<string, Place>;
}

function byId<T extends { id: string }>(items: readonly T[]): Map<string, T> {
  return new Map(items.map((item) => [item.id, item]));
}

const indexCache = new WeakMap<Bundle, BundleIndex>();

/**
 * Lookup maps for a bundle, built once per bundle object. A bundle is treated as read-only:
 * changing its arrays after the first call returns a stale index.
 */
export function indexBundle(bundle: Bundle): BundleIndex {
  const cached = indexCache.get(bundle);
  if (cached !== undefined) {
    return cached;
  }
  const index: BundleIndex = {
    nodes: byId(bundle.nodes),
    claims: byId(bundle.claims),
    sources: byId(bundle.sources),
    snapshots: byId(bundle.snapshots),
    places: byId(bundle.places),
  };
  indexCache.set(bundle, index);
  return index;
}

/** The items for the ids that resolve, in the order the ids are given. Unknown ids are dropped. */
export function resolve<T>(ids: readonly string[], lookup: ReadonlyMap<string, T>): T[] {
  const found: T[] = [];
  for (const id of ids) {
    const item = lookup.get(id);
    if (item !== undefined) {
      found.push(item);
    }
  }
  return found;
}

/** The values once each, in first-seen order. */
export function unique<T>(items: readonly T[]): T[] {
  return [...new Set(items)];
}
