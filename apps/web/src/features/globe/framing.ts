import { DEG, greatCircleAngle, sphereCentroid, type GeoPosition } from '../../data';

/** The sphere's diameter as a share of the shorter side of the plate, at the least zoom. */
export const DISC_SHARE = 0.985;
/** The least a view zooms: the whole sphere in view, with a margin. This is the default. */
export const MIN_ZOOM = 1;
/** The most a view zooms in. Closer than this the limb or the locator would be lost; a cluster frames at this zoom. */
export const MAX_ZOOM = 3.5;
/** Share of the half shorter side that a framed cluster should reach. */
export const FILL_TARGET = 0.7;
/** A place farther out than this share of the half shorter side is not held in a cluster's view. */
export const FILL_LIMIT = 0.92;
/** Extra angle, in degrees, the fit allows past the farthest place, so no dot sits on the edge. */
export const FRAME_MARGIN_DEG = 4;
/** A view never centres above this latitude, north or south. */
export const MAX_CENTRE_LAT = 60;

/** Clamps a view centre's latitude to the band a reader can take in at a glance. */
export function clampCentreLat(lat: number): number {
  return Math.max(-MAX_CENTRE_LAT, Math.min(MAX_CENTRE_LAT, lat));
}

/**
 * The zoom at which a cap of `capDeg` around the view centre reaches FILL_TARGET of the half shorter
 * side of the plate. The plate's size cancels out, so the zoom depends on the cluster alone. Clamped
 * to [MIN_ZOOM, MAX_ZOOM]. A cap of 90 degrees or more is the whole visible hemisphere, so it keeps
 * MIN_ZOOM. A single place (cap 0) takes MAX_ZOOM.
 */
export function zoomForCap(capDeg: number): number {
  if (capDeg >= 90) {
    return MIN_ZOOM;
  }
  const zoom = FILL_TARGET / (DISC_SHARE * Math.sin(Math.max(0, capDeg) * DEG));
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/**
 * Share of the half shorter side at which a point `capDeg` from the view centre lands, at `zoom`.
 * 1 is the plate's edge. Infinity past the limb, where the point is not visible at all.
 */
export function fillFor(capDeg: number, zoom: number): number {
  if (capDeg >= 90) {
    return Number.POSITIVE_INFINITY;
  }
  return zoom * DISC_SHARE * Math.sin(capDeg * DEG);
}

export interface FramedView {
  lat: number;
  lon: number;
  zoom: number;
  /** Angle, in degrees, from the centre to the farthest framed place. */
  capDeg: number;
  /** Share of the half shorter side the farthest place sits at, at this zoom (see fillFor). */
  fill: number;
}

/**
 * The view for a set of places: centred on their centroid (latitude clamped), zoomed so the farthest
 * place, with FRAME_MARGIN_DEG to spare, reaches FILL_TARGET of the plate. Null for no places.
 */
export function frameView(points: readonly GeoPosition[]): FramedView | null {
  const centroid = sphereCentroid(points);
  if (centroid === null) {
    return null;
  }
  const centre = { lat: clampCentreLat(centroid.lat), lon: centroid.lon };
  const capDeg = points.reduce((max, point) => Math.max(max, greatCircleAngle(centre, point)), 0);
  const zoom = zoomForCap(capDeg + FRAME_MARGIN_DEG);
  return { ...centre, zoom, capDeg, fill: fillFor(capDeg, zoom) };
}
