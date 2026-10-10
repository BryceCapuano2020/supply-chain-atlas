import { destinationPoint } from './geo';
import type { GlobeArc, GlobePoint } from './data';
import type { Palette } from './palette';
import { withAlpha } from './palette';

const FADED = { arc: 0.16, point: 0.3, ring: 0.2 };
const PRECISE = new Set(['site', 'city']);
const GRATICULE_STEP = 30;
const RING_RADIUS = { precise: 1.6, imprecise: 4.2 };
export const LAND_ALTITUDE = 0.002;
const PATH_ALTITUDE = 0.0045;
const POINT_ALTITUDE = 0.008;

export interface ArcDatum {
  key: string;
  startLat: number;
  startLng: number;
  endLat: number;
  endLng: number;
  color: string;
  stroke: number | null;
  dashLength: number;
  dashGap: number;
  dashInitialGap: number;
  dashAnimateTime: number;
}

export interface PointDatum {
  id: string;
  lat: number;
  lng: number;
  color: string;
  radius: number;
  altitude: number;
}

export interface PathDatum {
  key: string;
  points: { lat: number; lng: number; alt: number }[];
  color: string;
}

export interface LabelDatum {
  id: string;
  lat: number;
  lng: number;
  label: string;
  imprecise: boolean;
}

export function isPrecise(precision: string): boolean {
  return PRECISE.has(precision);
}

/**
 * Cited arcs are a solid line with a light dash moving from upstream to downstream. Probable
 * arcs are a fine dashed ink line with no animation.
 */
export function arcLayer(
  arcs: readonly GlobeArc[],
  palette: Palette,
  anyActive: boolean,
): ArcDatum[] {
  const layers: ArcDatum[] = [];
  for (const arc of arcs) {
    const shared = {
      startLat: arc.from.lat,
      startLng: arc.from.lon,
      endLat: arc.to.lat,
      endLng: arc.to.lon,
    };
    const dim = anyActive && !arc.active;
    if (arc.tier === 'cited') {
      layers.push({
        ...shared,
        key: arc.id,
        color: withAlpha(palette.accent, dim ? FADED.arc : 1),
        stroke: 0.3,
        dashLength: 1,
        dashGap: 0,
        dashInitialGap: 0,
        dashAnimateTime: 0,
      });
      layers.push({
        ...shared,
        key: `${arc.id}:flow`,
        color: withAlpha(palette.paper, dim ? FADED.arc : 0.95),
        stroke: 0.6,
        dashLength: 0.04,
        dashGap: 0.96,
        dashInitialGap: 0,
        dashAnimateTime: 3600,
      });
    } else if (arc.kind === 'possible') {
      layers.push({
        ...shared,
        key: arc.id,
        color: withAlpha(palette.ink, dim ? FADED.arc * 0.5 : 0.5),
        stroke: null,
        dashLength: 0.012,
        dashGap: 0.026,
        dashInitialGap: 0,
        dashAnimateTime: 0,
      });
    } else {
      layers.push({
        ...shared,
        key: arc.id,
        color: withAlpha(palette.ink, dim ? FADED.arc : 0.42),
        stroke: null,
        dashLength: 0.03,
        dashGap: 0.02,
        dashInitialGap: 0,
        dashAnimateTime: 0,
      });
    }
  }
  return layers;
}

/**
 * A small ink dot for a precise place. An imprecise place (country or region) gets a dot the
 * colour of the paper, so it reads as a hollow mark rather than an exact spot.
 */
export function pointLayer(
  points: readonly GlobePoint[],
  palette: Palette,
  anyActive: boolean,
): PointDatum[] {
  return points.map((point) => {
    const precise = isPrecise(point.precision);
    let color: string;
    if (!precise) {
      color = palette.paper;
    } else if (point.active) {
      color = palette.accent;
    } else {
      color = withAlpha(palette.ink, anyActive ? FADED.point : 0.9);
    }
    return {
      id: point.id,
      lat: point.lat,
      lng: point.lon,
      color,
      radius: precise ? 0.34 : 0.5,
      altitude: POINT_ALTITUDE,
    };
  });
}

function circle(center: { lat: number; lon: number }, radius: number): PathDatum['points'] {
  const points: PathDatum['points'] = [];
  for (let bearing = 0; bearing <= 360; bearing += 15) {
    const p = destinationPoint(center, bearing, radius);
    points.push({ lat: p.lat, lng: p.lon, alt: PATH_ALTITUDE });
  }
  return points;
}

/**
 * A hollow ring around each place. Precise places get a tight ring in ink or, when active,
 * accent. Imprecise places get a wider, softer ring to show the location is approximate.
 */
export function ringLayer(
  points: readonly GlobePoint[],
  palette: Palette,
  anyActive: boolean,
): PathDatum[] {
  return points.map((point) => {
    const precise = isPrecise(point.precision);
    let color: string;
    if (point.active) {
      color = withAlpha(palette.accent, 0.95);
    } else if (anyActive) {
      color = withAlpha(palette.ink, FADED.ring);
    } else {
      color = withAlpha(palette.ink, precise ? 0.6 : 0.32);
    }
    return {
      key: `ring:${point.id}`,
      points: circle(point, precise ? RING_RADIUS.precise : RING_RADIUS.imprecise),
      color,
    };
  });
}

/** Thin muted lines along the country borders, as paths so they sit clear of the land fills. */
export function borderLayer(
  lines: readonly (readonly (readonly number[])[])[],
  color: string,
): PathDatum[] {
  return lines.map((line, index) => ({
    key: `border:${index}`,
    points: line.map((position) => ({
      lat: position[1] ?? 0,
      lng: position[0] ?? 0,
      alt: PATH_ALTITUDE,
    })),
    color,
  }));
}

/** Meridians and parallels every GRATICULE_STEP degrees, in the line colour. */
export function graticuleLayer(palette: Palette): PathDatum[] {
  const paths: PathDatum[] = [];
  for (let lon = -180; lon < 180; lon += GRATICULE_STEP) {
    const points: PathDatum['points'] = [];
    for (let lat = -90; lat <= 90; lat += 2) {
      points.push({ lat, lng: lon, alt: PATH_ALTITUDE });
    }
    paths.push({ key: `meridian:${lon}`, points, color: palette.graticule });
  }
  for (let lat = -60; lat <= 60; lat += GRATICULE_STEP) {
    const points: PathDatum['points'] = [];
    for (let lng = -180; lng <= 180; lng += 2) {
      points.push({ lat, lng, alt: PATH_ALTITUDE });
    }
    paths.push({ key: `parallel:${lat}`, points, color: palette.graticule });
  }
  return paths;
}

/**
 * The short name of a place: the part of its label before a " · " separator. Bundle labels read
 * "Shenzhen · Xidesheng company context"; on the globe only "Shenzhen" is printed.
 */
export function shortPlaceName(label: string): string {
  const [head] = label.split(' · ');
  return head && head.trim() !== '' ? head.trim() : label;
}

/** Labels for the active places only, shown in DM Mono beside the dot. */
export function labelLayer(points: readonly GlobePoint[]): LabelDatum[] {
  return points
    .filter((point) => point.active)
    .map((point) => ({
      id: point.id,
      lat: point.lat,
      lng: point.lon,
      label: shortPlaceName(point.label),
      imprecise: !isPrecise(point.precision),
    }));
}
