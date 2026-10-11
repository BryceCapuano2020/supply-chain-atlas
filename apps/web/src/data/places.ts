import { distanceKm } from './distance';
import { roundKm } from './format';
import { indexBundle } from './resolve';
import { isContextRelationship, SITE_RELATIONSHIP } from './supply';

import type { Bundle, Edge, Place } from '../contract/types';

/**
 * How a located place is used on the globe. A `site` is a plant or company location that a maker
 * operates: a hollow ring, never a solid line (E1). `context` places are reached only through
 * context relationships and are never connected to a part (E3). `industry` places are country
 * totals for industry statistics. `place` is any other located place. `purchase` is the shop.
 */
export type PlaceRole = 'purchase' | 'site' | 'context' | 'industry' | 'place';

const PRECISION_RANK: Readonly<Record<string, number>> = {
  site: 0,
  city: 1,
  region: 2,
  country: 3,
};
const UNRANKED = 4;

/** Lower is more precise. Unknown precisions rank last. */
export function precisionRank(precision: string): number {
  return PRECISION_RANK[precision] ?? UNRANKED;
}

/** The place where the product was bought: the first place that lists a product node. */
export function purchasePlace(bundle: Bundle): Place | undefined {
  const products = new Set(
    bundle.nodes.filter((node) => node.kind === 'product').map((node) => node.id),
  );
  return bundle.places.find((place) => place.node_ids.some((id) => products.has(id)));
}

/** The role of every place in the bundle. Purchase wins, then context, then industry totals, then sites. */
export function placeRoles(bundle: Bundle): Map<string, PlaceRole> {
  const index = indexBundle(bundle);
  const nodes = index.nodes;
  const products = new Set(
    bundle.nodes.filter((node) => node.kind === 'product').map((node) => node.id),
  );
  const touching = new Map<string, Edge[]>();
  for (const edge of bundle.edges) {
    for (const id of [edge.source, edge.target]) {
      touching.set(id, [...(touching.get(id) ?? []), edge]);
    }
  }
  const operating = new Set(
    bundle.edges
      .filter((edge) => edge.relationship === SITE_RELATIONSHIP)
      .map((edge) => edge.source),
  );
  // A place is context when every one of its nodes is reached only through context relationships.
  const onlyContext = (nodeIds: readonly string[]): boolean =>
    nodeIds.length > 0 &&
    nodeIds.every((nodeId) => {
      const edges = touching.get(nodeId) ?? [];
      return edges.length > 0 && edges.every((edge) => isContextRelationship(edge.relationship));
    });

  const roles = new Map<string, PlaceRole>();
  for (const place of bundle.places) {
    roles.set(place.id, roleOf(place));
  }
  return roles;

  function roleOf(place: Place): PlaceRole {
    if (place.node_ids.some((id) => products.has(id))) {
      return 'purchase';
    }
    // Place roles are editorial scope labels. Honor them before inferring a role from the node kind;
    // a company address remains context even when the same actor is connected to a part.
    if (place.role === 'company_context') {
      return 'context';
    }
    if (place.role === 'world_context') {
      return 'industry';
    }
    const scopes = place.claim_ids.flatMap((claimId) => {
      const claim = index.claims.get(claimId);
      return claim === undefined ? [] : [claim.scope];
    });
    if (scopes.includes('company_context') && !scopes.includes('published_build')) {
      return 'context';
    }
    if (onlyContext(place.node_ids)) {
      return 'context';
    }
    if (place.precision === 'country') {
      return 'industry';
    }
    const operated = place.node_ids.some((id) => operating.has(id));
    if (
      operated ||
      place.node_ids.some((id) => {
        const kind = nodes.get(id)?.kind;
        return kind === 'facility' || kind === 'actor';
      })
    ) {
      return 'site';
    }
    return 'place';
  }
}

/** The most precise place for each node. Ties keep bundle order. */
export function primaryPlaceByNode(bundle: Bundle): Map<string, Place> {
  const ranked = [...bundle.places].sort(
    (a, b) => precisionRank(a.precision) - precisionRank(b.precision),
  );
  const primary = new Map<string, Place>();
  for (const place of ranked) {
    for (const nodeId of place.node_ids) {
      if (!primary.has(nodeId)) {
        primary.set(nodeId, place);
      }
    }
  }
  return primary;
}

/**
 * A place's short name, without its descriptive tail or its region: "Riverton · Acme Works" becomes
 * "Riverton", and "Lakeside, Anyland" becomes "Lakeside".
 */
export function placeName(label: string): string {
  const [head] = label.split(' · ');
  const [city] = (head ?? label).split(',');
  const name = (city ?? head ?? label).trim();
  return name !== '' ? name : label;
}

/** Straight-line kilometres from the purchase place, to the nearest 100 km. Null without one. */
export function kmFromPurchase(purchase: Place | undefined, place: Place): number | null {
  if (purchase === undefined) {
    return null;
  }
  return roundKm(distanceKm(purchase, place));
}

/** The farthest place among the given places, measured from the purchase place, or null when none is located. */
export function farthestSite(
  purchase: Place | undefined,
  places: readonly Place[],
): { place: Place; km: number } | null {
  let best: { place: Place; km: number } | null = null;
  for (const place of places) {
    const km = kmFromPurchase(purchase, place);
    if (km !== null && (best === null || km > best.km)) {
      best = { place, km };
    }
  }
  return best;
}
