import type { GlobeArc } from './data';
import type { Palette } from './palette';
import { withAlpha } from './palette';

const FADED_ARC = 0.16;
const GRATICULE_STEP = 30;
export const LAND_ALTITUDE = 0.002;
const PATH_ALTITUDE = 0.0045;
/**
 * A possible path rises well clear of the surface, so the whole arc stays above the limb and is
 * drawn as one continuous line, never broken where it passes behind the sphere (E2).
 */
export const POSSIBLE_ARC_ALTITUDE = 0.14;

export interface ArcDatum {
  key: string;
  startLat: number;
  startLng: number;
  endLat: number;
  endLng: number;
  /** Height of the arc's apex above the surface. Undefined keeps the globe's automatic height. */
  altitude?: number;
  color: string;
  stroke: number | null;
  dashLength: number;
  dashGap: number;
  dashInitialGap: number;
  dashAnimateTime: number;
}

export interface PathDatum {
  key: string;
  points: { lat: number; lng: number; alt: number }[];
  color: string;
}

/**
 * Cited arcs are a solid orange line with a light dash moving from upstream to downstream.
 * Probable arcs are a dashed ink line with no animation. Possible paths are a dotted ink
 * hairline, dark enough to read, with no animation (E2).
 */
export function arcLayer(
  arcs: readonly GlobeArc[],
  palette: Palette,
  anyActive: boolean,
  /** False when motion is off (paused by the reader, or reduced motion): cited arcs stop flowing. */
  animate = true,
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
        color: withAlpha(palette.accent, dim ? FADED_ARC : 1),
        stroke: 0.3,
        dashLength: 1,
        dashGap: 0,
        dashInitialGap: 0,
        dashAnimateTime: 0,
      });
      if (animate) {
        layers.push({
          ...shared,
          key: `${arc.id}:flow`,
          color: withAlpha(palette.paper, dim ? FADED_ARC : 0.95),
          stroke: 0.6,
          dashLength: 0.04,
          dashGap: 0.96,
          dashInitialGap: 0,
          dashAnimateTime: 3600,
        });
      }
    } else if (arc.kind === 'possible') {
      layers.push({
        ...shared,
        altitude: POSSIBLE_ARC_ALTITUDE,
        key: arc.id,
        color: withAlpha(palette.ink, dim ? FADED_ARC : 0.7),
        stroke: null,
        // Dots, not dashes: probable lines are dashed, so a possible path must read as dotted (E2).
        dashLength: 0.006,
        dashGap: 0.024,
        dashInitialGap: 0,
        dashAnimateTime: 0,
      });
    } else {
      layers.push({
        ...shared,
        key: arc.id,
        color: withAlpha(palette.ink, dim ? FADED_ARC : 0.8),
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
 * The short name of a place, for the globe: the part of its label before a " · " separator, and
 * before a comma. Bundle labels read "Shenzhen · Xidesheng company context" or "Ehime Prefecture,
 * Japan · Toray Ehime complex"; on the globe only "Shenzhen" or "Ehime Prefecture" is printed.
 */
export function shortPlaceName(label: string): string {
  const [head] = label.split(' · ');
  const name = (head ?? '').split(',')[0]?.trim() ?? '';
  return name !== '' ? name : label;
}
