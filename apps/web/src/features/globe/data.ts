import type { Bundle, Claim, Place, RouteLeg, Tier } from '../../contract/types';
import { isContextRelationship } from '../journey/supply';
import { fitView } from './fit';

export interface GlobePoint {
  id: string;
  lat: number;
  lon: number;
  label: string;
  tier: Tier;
  active: boolean;
  precision: string;
  /** A candidate site: a plant a maker operates, not yet tied to this part (E1). */
  site?: boolean;
  /** The place where the product was bought. */
  purchase?: boolean;
}

/**
 * `cited` and `probable` lines come from the bundle. `possible` is derived here: a faint dotted
 * hairline from an upstream place to where the product was bought, meaning "if it came from
 * here, it travelled about this far". It is not a recorded shipment (E2).
 */
export type ArcKind = 'cited' | 'probable' | 'possible';

export interface GlobeArc {
  id: string;
  from: { lat: number; lon: number };
  to: { lat: number; lon: number };
  tier: Tier;
  kind: ArcKind;
  active: boolean;
}

export interface GlobeFocus {
  lat: number;
  lon: number;
  /** Camera distance above the surface in globe radii. Defaults to the scene's focus altitude. */
  altitude?: number;
}

/**
 * `frame` fits the active places and turns to them. `default` shows the whole globe with no focus,
 * so it turns slowly on its own.
 */
export type GlobeViewMode = 'frame' | 'default';

export interface GlobeOptions {
  activeNodeIds: readonly string[];
  activePlaceIds: readonly string[];
  activeRouteIds: readonly string[];
  /** Places to draw possible paths from, normally the upstream places of the active part. */
  possibleFromPlaceIds?: readonly string[];
  /** Places that are candidate sites for the active part. */
  sitePlaceIds?: readonly string[];
  /** `frame` fits the active places, `default` keeps the whole globe turning. Defaults to `frame`. */
  view?: GlobeViewMode;
}

export interface GlobeData {
  points: GlobePoint[];
  arcs: GlobeArc[];
  focus: GlobeFocus | null;
}

const PRECISION_RANK = new Map<string, number>([
  ['site', 0],
  ['city', 1],
  ['region', 2],
  ['country', 3],
]);
const UNRANKED = 4;

interface ArcCandidate {
  id: string;
  from: Place;
  to: Place;
  tier: Tier;
  active: boolean;
}

/**
 * Tier of a set of claims (decision D2): `cited` only if every resolvable claim is cited,
 * `probable` if any is probable. No resolvable claims is `probable`: nothing positive
 * supports the line or point, so it is not drawn as sourced.
 */
function tierFromClaims(claimIds: readonly string[], claims: ReadonlyMap<string, Claim>): Tier {
  let resolved = 0;
  for (const id of claimIds) {
    const claim = claims.get(id);
    if (claim === undefined) {
      continue;
    }
    resolved += 1;
    if (claim.tier === 'probable') {
      return 'probable';
    }
  }
  return resolved === 0 ? 'probable' : 'cited';
}

function routeTier(route: RouteLeg, claims: ReadonlyMap<string, Claim>): Tier {
  return route.tier === 'probable' ? 'probable' : tierFromClaims(route.claim_ids, claims);
}

/** The most precise place for each node. Ties keep bundle order. */
function primaryPlaceByNode(places: readonly Place[]): Map<string, Place> {
  const rank = (place: Place) => PRECISION_RANK.get(place.precision) ?? UNRANKED;
  const ranked = [...places].sort((a, b) => rank(a) - rank(b));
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
 * One arc per directed pair of coordinates. A `cited` candidate replaces a `probable` one
 * for the same pair. Arcs between identical coordinates are dropped.
 */
function dedupeArcs(candidates: readonly ArcCandidate[]): GlobeArc[] {
  const byKey = new Map<string, GlobeArc>();
  for (const candidate of candidates) {
    const { from, to } = candidate;
    if (from.lat === to.lat && from.lon === to.lon) {
      continue;
    }
    const key = `${from.lat},${from.lon}>${to.lat},${to.lon}`;
    const existing = byKey.get(key);
    if (existing === undefined) {
      byKey.set(key, {
        id: candidate.id,
        from: { lat: from.lat, lon: from.lon },
        to: { lat: to.lat, lon: to.lon },
        tier: candidate.tier,
        kind: candidate.tier,
        active: candidate.active,
      });
      continue;
    }
    const upgrade = candidate.tier === 'cited' && existing.tier === 'probable';
    byKey.set(key, {
      ...existing,
      id: upgrade ? candidate.id : existing.id,
      tier: upgrade ? 'cited' : existing.tier,
      kind: upgrade ? 'cited' : existing.kind,
      active: existing.active || candidate.active,
    });
  }
  return [...byKey.values()];
}

/** The place where the product was bought: the first place that lists a product node. */
function purchasePlace(bundle: Bundle): Place | undefined {
  const productIds = new Set(
    bundle.nodes.filter((node) => node.kind === 'product').map((n) => n.id),
  );
  return bundle.places.find((place) => place.node_ids.some((id) => productIds.has(id)));
}

/**
 * Derived `possible` arcs: from each located place given, to the purchase place. Places that
 * share the purchase place's coordinates are skipped, as are coordinates already drawn. An arc
 * is active when its start place is an active point.
 */
function possibleArcs(
  from: readonly Place[],
  to: Place | undefined,
  taken: ReadonlySet<string>,
  activePointIds: ReadonlySet<string>,
): GlobeArc[] {
  if (to === undefined) {
    return [];
  }
  const arcs: GlobeArc[] = [];
  const seen = new Set<string>(taken);
  for (const place of from) {
    if (place.lat === to.lat && place.lon === to.lon) {
      continue;
    }
    const key = `${place.lat},${place.lon}>${to.lat},${to.lon}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    arcs.push({
      id: `possible:${place.id}`,
      from: { lat: place.lat, lon: place.lon },
      to: { lat: to.lat, lon: to.lon },
      tier: 'probable',
      kind: 'possible',
      active: activePointIds.has(place.id),
    });
  }
  return arcs;
}

/** The view for the active points. Upstream places come first and the purchase place last. */
function focusFor(
  points: readonly GlobePoint[],
  purchaseId: string | undefined,
  mode: GlobeViewMode,
): GlobeFocus | null {
  const active = points
    .filter((point) => point.active)
    .sort((a, b) => Number(a.id === purchaseId) - Number(b.id === purchaseId));
  if (mode === 'default' || active.length === 0) {
    return null;
  }
  const fit = fitView(active.map((point) => ({ lat: point.lat, lon: point.lon })));
  return fit ? { lat: fit.lat, lon: fit.lon, altitude: fit.altitude } : null;
}

/**
 * Points, arcs and camera focus for the globe, from a bundle and the current selection.
 *
 * Arcs come from `bundle.routes`, plus one per edge whose source and target nodes both have a
 * place (the most precise place of each node). `source` is upstream, `target` downstream.
 * Context-only relationships (E3) are not supply links, so they never draw an arc.
 * A point or arc is active when the selection names it, or when it touches an active node or
 * route. Points at the ends of an active arc are active too, so the chain reads end to end.
 *
 * The focus frames the active points, upstream first and the purchase place last, and drops
 * points from the end only when they cannot fit on the near side of the globe.
 */
export function buildGlobeData(bundle: Bundle, opts: GlobeOptions): GlobeData {
  const claims = new Map<string, Claim>(bundle.claims.map((claim) => [claim.id, claim]));
  const places = new Map<string, Place>(bundle.places.map((place) => [place.id, place]));
  const activeNodes = new Set(opts.activeNodeIds);
  const activePlaces = new Set(opts.activePlaceIds);
  const activeRoutes = new Set(opts.activeRouteIds);
  const primary = primaryPlaceByNode(bundle.places);

  const candidates: ArcCandidate[] = [];
  for (const route of bundle.routes) {
    const from = places.get(route.from_place_id);
    const to = places.get(route.to_place_id);
    if (from === undefined || to === undefined) {
      continue;
    }
    candidates.push({
      id: route.id,
      from,
      to,
      tier: routeTier(route, claims),
      active: activeRoutes.has(route.id) || route.node_ids.some((id) => activeNodes.has(id)),
    });
  }
  for (const edge of bundle.edges) {
    if (isContextRelationship(edge.relationship)) {
      continue;
    }
    const from = primary.get(edge.source);
    const to = primary.get(edge.target);
    if (from === undefined || to === undefined) {
      continue;
    }
    candidates.push({
      id: edge.id,
      from,
      to,
      tier: tierFromClaims(edge.claim_ids, claims),
      active: activeNodes.has(edge.source) || activeNodes.has(edge.target),
    });
  }

  const endpointIds = new Set<string>();
  for (const candidate of candidates) {
    if (candidate.active) {
      endpointIds.add(candidate.from.id);
      endpointIds.add(candidate.to.id);
    }
  }

  const purchase = purchasePlace(bundle);
  const sites = new Set(opts.sitePlaceIds ?? []);
  const points: GlobePoint[] = bundle.places.map((place) => ({
    id: place.id,
    lat: place.lat,
    lon: place.lon,
    label: place.label,
    tier: tierFromClaims(place.claim_ids, claims),
    active:
      activePlaces.has(place.id) ||
      place.node_ids.some((id) => activeNodes.has(id)) ||
      endpointIds.has(place.id),
    precision: place.precision,
    site: sites.has(place.id),
    purchase: place.id === purchase?.id,
  }));

  const arcs = dedupeArcs(candidates);
  const fromPlaces = (opts.possibleFromPlaceIds ?? []).flatMap((id) => {
    const place = places.get(id);
    return place === undefined || place.id === purchase?.id ? [] : [place];
  });
  const taken = new Set(
    arcs.map((arc) => `${arc.from.lat},${arc.from.lon}>${arc.to.lat},${arc.to.lon}`),
  );
  const activePointIds = new Set(points.filter((point) => point.active).map((point) => point.id));
  const possible = possibleArcs(fromPlaces, purchase, taken, activePointIds);

  const focus = focusFor(points, purchase?.id, opts.view ?? 'frame');
  return { points, arcs: [...arcs, ...possible], focus };
}
