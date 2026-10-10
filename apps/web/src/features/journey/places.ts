import type { Bundle, BundleNode, Place } from '../../contract/types';
import { distanceKm } from '../globe/geo';
import { isContextRelationship, SITE_RELATIONSHIP } from './supply';

/**
 * How a located place is used on the globe. A `site` is a plant or company location that a maker
 * operates: a hollow ring, never a solid line (E1). `context` places are reached only through
 * context relationships and are never connected to a part (E3). `industry` places are country
 * totals for industry statistics. `place` is any other located place.
 */
export type PlaceRole = 'purchase' | 'site' | 'context' | 'industry' | 'place';

/** The place where the product was bought: the first place that lists a product node. */
export function purchasePlace(bundle: Bundle): Place | undefined {
  const products = new Set(bundle.nodes.filter((node) => node.kind === 'product').map((n) => n.id));
  return bundle.places.find((place) => place.node_ids.some((id) => products.has(id)));
}

/** True when every node of the place is reached only through context relationships. */
function onlyContext(bundle: Bundle, nodeIds: readonly string[]): boolean {
  if (nodeIds.length === 0) {
    return false;
  }
  return nodeIds.every((nodeId) => {
    const touching = bundle.edges.filter(
      (edge) => edge.source === nodeId || edge.target === nodeId,
    );
    return (
      touching.length > 0 && touching.every((edge) => isContextRelationship(edge.relationship))
    );
  });
}

/** The role of a place. Purchase wins, then context, then industry totals, then sites. */
export function placeRole(bundle: Bundle, place: Place): PlaceRole {
  const products = new Set(bundle.nodes.filter((node) => node.kind === 'product').map((n) => n.id));
  if (place.node_ids.some((id) => products.has(id))) {
    return 'purchase';
  }
  if (onlyContext(bundle, place.node_ids)) {
    return 'context';
  }
  if (place.precision === 'country') {
    return 'industry';
  }
  const nodes = new Map<string, BundleNode>(bundle.nodes.map((node) => [node.id, node]));
  const operated = bundle.edges.some(
    (edge) => edge.relationship === SITE_RELATIONSHIP && place.node_ids.includes(edge.source),
  );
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

/**
 * A place's short name, without its descriptive tail or its region: "Shenzhen · Xidesheng" becomes
 * "Shenzhen", and "Decatur, United States" becomes "Decatur".
 */
export function placeName(label: string): string {
  const [head] = label.split(' · ');
  const [city] = (head ?? label).split(',');
  const name = (city ?? head ?? label).trim();
  return name !== '' ? name : label;
}

/** Straight-line distance in km from the purchase place, rounded to the nearest 10 km. Null without one. */
export function kmFromPurchase(bundle: Bundle, place: Place): number | null {
  const purchase = purchasePlace(bundle);
  if (purchase === undefined) {
    return null;
  }
  return Math.round(distanceKm(purchase, place) / 10) * 10;
}

const KM = new Intl.NumberFormat('en-US');

/** "8,650 km": the number in kilometres with thousands separators. */
export function formatKm(km: number): string {
  return `${KM.format(Math.round(km))} km`;
}

/** The farthest candidate site among the given places, or null when none is located. */
export function farthestSite(
  bundle: Bundle,
  places: readonly Place[],
): { place: Place; km: number } | null {
  let best: { place: Place; km: number } | null = null;
  for (const place of places) {
    const km = kmFromPurchase(bundle, place);
    if (km !== null && (best === null || km > best.km)) {
      best = { place, km };
    }
  }
  return best;
}
