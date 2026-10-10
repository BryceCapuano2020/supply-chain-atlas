import type { Bundle, Claim, Place, RouteLeg, Tier } from '../../contract/types';
import { isContextRelationship, SITE_RELATIONSHIP } from '../journey/supply';
import { formatKm, kmFromPurchase, placeName, placeRole, purchasePlace } from '../journey/places';
import type { PlaceRole } from '../journey/places';
import { fitView } from './fit';
import { greatCircleAngle, visibleCapDeg } from './geo';

export interface GlobePoint {
  id: string;
  lat: number;
  lon: number;
  /** The place's full label, as the bundle words it. */
  label: string;
  /** The text the globe prints beside the mark. */
  caption: string;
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
/** Margin, in degrees, kept inside the visible cap so a possible path never meets the limb. */
const CAP_MARGIN_DEG = 6;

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
 * The view for the active points. Upstream places come first and the purchase place last. The
 * focus frames them, and drops points from the end only when they cannot fit on the near side.
 */
function focusFor(
  points: readonly GlobePoint[],
  purchaseId: string | undefined,
  mode: GlobeViewMode,
  /** Frame the purchase place too, so the possible paths to it can be seen. */
  withPurchase: boolean,
): GlobeFocus | null {
  const active = points
    .filter((point) => point.active || (withPurchase && point.id === purchaseId))
    .sort((a, b) => Number(a.id === purchaseId) - Number(b.id === purchaseId));
  if (mode === 'default' || active.length === 0) {
    return null;
  }
  const fit = fitView(active.map((point) => ({ lat: point.lat, lon: point.lon })));
  return fit ? { lat: fit.lat, lon: fit.lon, altitude: fit.altitude } : null;
}

/**
 * The text the globe prints beside a mark: the short name, then what matters about the place. A
 * country total says so; a place the reader is looking at gets its straight-line distance.
 */
function captionFor(place: Place, role: PlaceRole, active: boolean, km: number | null): string {
  const name = placeName(place.label);
  if (role === 'purchase') {
    return `${name} · shop`;
  }
  if (role === 'context') {
    return `${name} · context`;
  }
  if (role === 'industry') {
    return `${name} (industry data)`;
  }
  if (active && km !== null) {
    return `${name} · ${formatKm(km)}`;
  }
  return name;
}

/**
 * Points, arcs and camera focus for the globe, from a bundle and the current selection.
 *
 * Solid and dashed arcs come from `bundle.routes`, plus one per supply edge whose source and
 * target nodes both have a place (the most precise place of each node). `source` is upstream,
 * `target` downstream. Context relationships (E3) and candidate-site relationships (E1,
 * `operates_site`) are not supply links, so they never draw an arc. A point or arc is active when
 * the selection names it, or when it touches an active node or route.
 *
 * A possible path (E2) is drawn only when both of its ends lie inside the cap the camera can see,
 * so it never runs over the limb, and only from an active focus.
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
  const provisional = bundle.places.map((place) => {
    const role = roles.get(place.id) ?? 'place';
    const active =
      activePlaces.has(place.id) ||
      place.node_ids.some((id) => activeNodes.has(id)) ||
      endpointIds.has(place.id);
    const km = kmFromPurchase(bundle, place);
    return {
      id: place.id,
      lat: place.lat,
      lon: place.lon,
      label: place.label,
      caption: captionFor(place, role, active, km),
      tier: tierFromClaims(place.claim_ids, claims),
      active,
      precision: place.precision,
      role,
      km,
      site: sites.has(place.id) || role === 'site',
      purchase: place.id === purchase?.id,
    } satisfies GlobePoint;
  });

  const withPurchase = (opts.possibleFromPlaceIds ?? []).length > 0 && purchase !== undefined;
  const focus = focusFor(provisional, purchase?.id, opts.view ?? 'frame', withPurchase);
  const activePointIds = new Set(
    provisional.filter((point) => point.active).map((point) => point.id),
  );
  const taken = new Set(
    supplyArcs.map((arc) => `${arc.from.lat},${arc.from.lon}>${arc.to.lat},${arc.to.lon}`),
  );
  const possible = possibleArcs(opts, places, purchase, focus, activePointIds, taken);
  return { points: provisional, arcs: [...supplyArcs, ...possible], focus };
}

/**
 * Derived `possible` arcs (E2): from each located upstream place given, to the purchase place.
 * An arc is drawn only when both ends sit inside the cap the camera can see from the focus, so
 * it never runs over the limb. An arc is active when its start place is an active point.
 */
function possibleArcs(
  opts: GlobeOptions,
  places: ReadonlyMap<string, Place>,
  purchase: Place | undefined,
  focus: GlobeFocus | null,
  activePointIds: ReadonlySet<string>,
  taken: ReadonlySet<string>,
): GlobeArc[] {
  if (purchase === undefined || focus === null) {
    return [];
  }
  const cap = visibleCapDeg(focus.altitude ?? 1.5) - CAP_MARGIN_DEG;
  const centre = { lat: focus.lat, lon: focus.lon };
  const visible = (place: { lat: number; lon: number }) => greatCircleAngle(centre, place) < cap;
  if (!visible(purchase)) {
    return [];
  }
  const seen = new Set<string>(taken);
  const arcs: GlobeArc[] = [];
  for (const id of opts.possibleFromPlaceIds ?? []) {
    const place = places.get(id);
    if (place === undefined || place.id === purchase.id) {
      continue;
    }
    if (place.lat === purchase.lat && place.lon === purchase.lon) {
      continue;
    }
    if (!visible(place)) {
      continue;
    }
    const key = `${place.lat},${place.lon}>${purchase.lat},${purchase.lon}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    arcs.push({
      id: `possible:${place.id}`,
      from: { lat: place.lat, lon: place.lon },
      to: { lat: purchase.lat, lon: purchase.lon },
      tier: 'probable',
      kind: 'possible',
      active: activePointIds.has(place.id),
    });
  }
  return arcs;
}
