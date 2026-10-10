import type { Bundle, Claim, Place, RouteLeg, Tier } from '../../contract/types';
import { isContextRelationship, SITE_RELATIONSHIP } from '../journey/supply';
import { formatKm, kmFromPurchase, placeName, placeRole, purchasePlace } from '../journey/places';
import type { PlaceRole } from '../journey/places';
import { clusterPlaces } from './clusters';
import { FILL_LIMIT, frameView } from './framing';
import { greatCircleAngle, sphereCentroid, type GeoPosition } from './geo';

export interface GlobePoint {
  id: string;
  lat: number;
  lon: number;
  /** The place's full label, as the bundle words it. */
  label: string;
  /** The text the globe prints beside the mark, in one line: the name, then the detail. */
  caption: string;
  /** The short name the globe prints first. */
  name: string;
  /** The second line of the label: the distance of an active place, or what the place is. */
  detail: string | null;
  tier: Tier;
  active: boolean;
  precision: string;
  role: PlaceRole;
  /** Straight-line kilometres from the purchase place, or null when there is no purchase place. */
  km: number | null;
  /** A candidate site (E1), drawn as a hollow ring and never as a solid line. */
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

/**
 * The possible paths to the purchase place, shortest first. When the purchase place is not in view,
 * the globe marks where the first path that is in view leaves the disc: "to San Francisco, 8,650 km".
 */
export interface GlobeExit {
  to: GeoPosition;
  name: string;
  paths: { from: GeoPosition; km: number }[];
}

export interface GlobeData {
  points: GlobePoint[];
  arcs: GlobeArc[];
  /** The first view of the tour: the largest cluster, or the only view. Null for the whole globe. */
  focus: GlobeFocus | null;
  /** One view per cluster of active places, largest first. Empty for the whole globe. */
  tour: GlobeFocus[];
  exit: GlobeExit | null;
}

/** Upstream places farther than this from their centroid are not framed with the purchase place. */
const PURCHASE_FRAME_DEG = 60;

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

/**
 * The views for the active places. Upstream places are clustered (clusters.ts). Each cluster is
 * framed on its own, and the purchase place joins a cluster only when it lies within
 * PURCHASE_FRAME_DEG of that cluster's centroid and the view still holds it. Otherwise the
 * possible paths run off the limb toward it. The whole globe, with no focus, has no views.
 */
function viewsFor(
  points: readonly GlobePoint[],
  purchase: GlobePoint | undefined,
  mode: GlobeViewMode,
): GlobeFocus[] {
  if (mode === 'default') {
    return [];
  }
  // Only the upstream places are framed. With none located, there is nothing to frame: the whole
  // globe turns, with its candidate sites and the shop shown as they are.
  const upstream = points.filter(
    (point) => point.active && !point.purchase && point.role !== 'context',
  );
  return clusterPlaces(upstream).flatMap((members) => {
    const base = frameView(members);
    if (base === null) {
      return [];
    }
    let view = base;
    const centroid = sphereCentroid(members);
    if (
      purchase !== undefined &&
      centroid !== null &&
      greatCircleAngle(centroid, purchase) <= PURCHASE_FRAME_DEG
    ) {
      const withPlace = frameView([...members, purchase]);
      if (withPlace !== null && withPlace.fill <= FILL_LIMIT) {
        view = withPlace;
      }
    }
    return [{ lat: view.lat, lon: view.lon, altitude: view.altitude }];
  });
}

/**
 * The text the globe prints beside a mark: the short name, and on the second line what matters about
 * the place. A country total says so; an active place gets its straight-line distance.
 */
function labelParts(
  place: Place,
  role: PlaceRole,
  active: boolean,
  km: number | null,
): { name: string; detail: string | null } {
  const name = placeName(place.label);
  if (role === 'purchase') {
    return { name, detail: 'shop' };
  }
  if (role === 'context') {
    return { name, detail: 'context' };
  }
  if (role === 'industry') {
    return { name, detail: 'industry data' };
  }
  if (active && km !== null) {
    return { name, detail: formatKm(km) };
  }
  return { name, detail: null };
}

/**
 * Points, arcs, views and the exit tag for the globe, from a bundle and the current selection.
 *
 * Solid and dashed arcs come from `bundle.routes`, plus one per supply edge whose source and
 * target nodes both have a place (the most precise place of each node). `source` is upstream,
 * `target` downstream. Context relationships (E3) and candidate-site relationships (E1,
 * `operates_site`) are not supply links, so they never draw an arc. A point or arc is active when
 * the selection names it, or when it touches an active node or route. Industry totals are drawn
 * only when active: they belong to the materials of one part, and to the overview.
 *
 * A possible path (E2) runs from each upstream place given to the purchase place. It is drawn in
 * full, and the part of it beyond the limb is hidden by the globe, never cut short.
 */
export function buildGlobeData(bundle: Bundle, opts: GlobeOptions): GlobeData {
  const claims = new Map<string, Claim>(bundle.claims.map((claim) => [claim.id, claim]));
  const places = new Map<string, Place>(bundle.places.map((place) => [place.id, place]));
  const activeNodes = new Set(opts.activeNodeIds);
  const activePlaces = new Set(opts.activePlaceIds);
  const activeRoutes = new Set(opts.activeRouteIds);
  const primary = primaryPlaceByNode(bundle.places);
  const purchase = purchasePlace(bundle);
  const roles = new Map<string, PlaceRole>(
    bundle.places.map((place) => [place.id, placeRole(bundle, place)]),
  );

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
    if (isContextRelationship(edge.relationship) || edge.relationship === SITE_RELATIONSHIP) {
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
  const supplyArcs = dedupeArcs(
    candidates.filter(
      (candidate) =>
        roles.get(candidate.from.id) !== 'context' && roles.get(candidate.to.id) !== 'context',
    ),
  );

  const endpointIds = new Set<string>();
  for (const candidate of candidates) {
    if (candidate.active) {
      endpointIds.add(candidate.from.id);
      endpointIds.add(candidate.to.id);
    }
  }

  const sites = new Set(opts.sitePlaceIds ?? []);
  const provisional: GlobePoint[] = [];
  for (const place of bundle.places) {
    const role = roles.get(place.id) ?? 'place';
    const active =
      activePlaces.has(place.id) ||
      place.node_ids.some((id) => activeNodes.has(id)) ||
      endpointIds.has(place.id);
    if (role === 'industry' && !active) {
      continue;
    }
    const km = kmFromPurchase(bundle, place);
    const parts = labelParts(place, role, active, km);
    provisional.push({
      id: place.id,
      lat: place.lat,
      lon: place.lon,
      label: place.label,
      caption: parts.detail === null ? parts.name : `${parts.name} · ${parts.detail}`,
      name: parts.name,
      detail: parts.detail,
      tier: tierFromClaims(place.claim_ids, claims),
      active,
      precision: place.precision,
      role,
      km,
      site: sites.has(place.id) || role === 'site',
      purchase: place.id === purchase?.id,
    });
  }

  const purchasePoint = provisional.find((point) => point.purchase);
  const tour = viewsFor(provisional, purchasePoint, opts.view ?? 'frame');
  const possible = possibleArcs(opts, places, purchase, provisional, taken(supplyArcs));
  const exit = exitFor(possible, purchase);
  return {
    points: provisional,
    arcs: [...supplyArcs, ...possible.arcs],
    focus: tour[0] ?? null,
    tour,
    exit,
  };
}

function taken(arcs: readonly GlobeArc[]): Set<string> {
  return new Set(arcs.map((arc) => `${arc.from.lat},${arc.from.lon}>${arc.to.lat},${arc.to.lon}`));
}

interface PossibleResult {
  arcs: GlobeArc[];
  /** The upstream places with a path to the purchase place, with the distance of each. */
  paths: { point: GlobePoint; km: number }[];
}

/**
 * Derived `possible` arcs (E2): from each located upstream place given, to the purchase place. An
 * arc is active when its start place is an active point. None are drawn without a purchase place.
 */
function possibleArcs(
  opts: GlobeOptions,
  places: ReadonlyMap<string, Place>,
  purchase: Place | undefined,
  points: readonly GlobePoint[],
  taken: ReadonlySet<string>,
): PossibleResult {
  if (purchase === undefined) {
    return { arcs: [], paths: [] };
  }
  const byId = new Map(points.map((point) => [point.id, point]));
  const seen = new Set<string>(taken);
  const arcs: GlobeArc[] = [];
  const paths: { point: GlobePoint; km: number }[] = [];
  for (const id of opts.possibleFromPlaceIds ?? []) {
    const place = places.get(id);
    if (place === undefined || place.id === purchase.id) {
      continue;
    }
    if (place.lat === purchase.lat && place.lon === purchase.lon) {
      continue;
    }
    const key = `${place.lat},${place.lon}>${purchase.lat},${purchase.lon}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    const point = byId.get(place.id);
    arcs.push({
      id: `possible:${place.id}`,
      from: { lat: place.lat, lon: place.lon },
      to: { lat: purchase.lat, lon: purchase.lon },
      tier: 'probable',
      kind: 'possible',
      active: point?.active === true,
    });
    const km = point?.km ?? null;
    if (km !== null && point !== undefined) {
      paths.push({ point, km });
    }
  }
  paths.sort((a, b) => a.km - b.km);
  return { arcs, paths };
}

/** The tag's paths: every possible path to the purchase place, when the purchase place has a path. */
function exitFor(possible: PossibleResult, purchase: Place | undefined): GlobeExit | null {
  if (purchase === undefined || possible.paths.length === 0) {
    return null;
  }
  return {
    to: { lat: purchase.lat, lon: purchase.lon },
    name: placeName(purchase.label),
    paths: possible.paths.map(({ point, km }) => ({
      from: { lat: point.lat, lon: point.lon },
      km,
    })),
  };
}
