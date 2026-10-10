import type { Bundle, Claim, Place, RouteLeg, Tier } from '../../contract/types';
import { type GeoPosition, sphereCentroid } from './geo';

export interface GlobePoint {
  id: string;
  lat: number;
  lon: number;
  label: string;
  tier: Tier;
  active: boolean;
  precision: string;
}

export interface GlobeArc {
  id: string;
  from: { lat: number; lon: number };
  to: { lat: number; lon: number };
  tier: Tier;
  active: boolean;
}

export interface GlobeOptions {
  activeNodeIds: readonly string[];
  activePlaceIds: readonly string[];
  activeRouteIds: readonly string[];
}

export interface GlobeData {
  points: GlobePoint[];
  arcs: GlobeArc[];
  focus: GeoPosition | null;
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
        active: candidate.active,
      });
      continue;
    }
    const upgrade = candidate.tier === 'cited' && existing.tier === 'probable';
    byKey.set(key, {
      ...existing,
      id: upgrade ? candidate.id : existing.id,
      tier: upgrade ? 'cited' : existing.tier,
      active: existing.active || candidate.active,
    });
  }
  return [...byKey.values()];
}

/**
 * Points, arcs and camera focus for the globe, from a bundle and the current selection.
 *
 * Arcs come from `bundle.routes`, plus one per edge whose source and target nodes both have a
 * place (the most precise place of each node). `source` is upstream, `target` downstream.
 * A point or arc is active when the selection names it, or when it touches an active node or
 * route. Points at the ends of an active arc are active too, so the chain reads end to end.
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
  }));

  const activePoints = points.filter((point) => point.active);
  const focus = sphereCentroid(activePoints.length > 0 ? activePoints : points);

  return { points, arcs: dedupeArcs(candidates), focus };
}
