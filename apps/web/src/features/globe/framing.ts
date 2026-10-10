import { greatCircleAngle, sphereCentroid, type GeoPosition } from './geo';

const DEG = Math.PI / 180;

/** Diameter of the sphere as a share of the shorter side of its box. Keeps the whole sphere in view. */
export const DISC_SHARE = 0.985;
/** Closest the camera comes, in globe radii above the surface: a single place never fills the disc. */
export const MIN_ALTITUDE = 1.4;
/** Farthest the camera pulls back. The view stays a near-flat plate, so the globe never looks tiny. */
export const MAX_ALTITUDE = 7;
/** Share of the disc radius the framed places should reach. */
export const FILL_TARGET = 0.7;
/** Most a view may reach. A cluster beyond this is split into a tour instead (see clusters.ts). */
export const FILL_LIMIT = 0.92;
/** Extra angle, in degrees, the fit allows past the farthest place, so no dot sits on the edge. */
export const FRAME_MARGIN_DEG = 4;
/** A view never centres above this latitude, north or south. */
export const MAX_CENTRE_LAT = 60;
/** Field of view of the globe camera before it is fitted (globe.gl default). */
export const BASE_FOV_DEG = 50;

/** Clamps a view centre's latitude to the band a reader can take in at a glance. */
export function clampCentreLat(lat: number): number {
  return Math.max(-MAX_CENTRE_LAT, Math.min(MAX_CENTRE_LAT, lat));
}

/**
 * Fraction of the disc radius at which a point `angleDeg` from the view centre lands, for a camera
 * `altitude` globe radii above the surface. 1 is the limb. Infinity past the horizon, where the
 * point is not visible at all.
 */
export function discFraction(angleDeg: number, altitude: number): number {
  const distance = 1 + Math.max(0, altitude);
  const t = angleDeg * DEG;
  const cosT = Math.cos(t);
  if (cosT * distance <= 1) {
    return Number.POSITIVE_INFINITY;
  }
  return (Math.sin(t) * Math.sqrt(distance * distance - 1)) / (distance - cosT);
}

/**
 * The altitude at which a cap of `capDeg` reaches `fill` of the disc radius. The fraction falls as
 * the camera pulls back, so the altitude is found by bisection. Clamped to the zoom range: a cap
 * that is already inside `fill` at the closest zoom keeps that zoom, and a cap too wide for the
 * farthest zoom stays at it.
 */
export function altitudeForFill(
  capDeg: number,
  fill: number = FILL_TARGET,
  min: number = MIN_ALTITUDE,
  max: number = MAX_ALTITUDE,
): number {
  if (discFraction(capDeg, min) <= fill) {
    return min;
  }
  if (discFraction(capDeg, max) >= fill) {
    return max;
  }
  let low = min;
  let high = max;
  for (let step = 0; step < 60; step += 1) {
    const middle = (low + high) / 2;
    if (discFraction(capDeg, middle) > fill) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return (low + high) / 2;
}

/**
 * Vertical field of view, in degrees, that keeps the sphere's diameter at DISC_SHARE of the shorter
 * side of a `width` by `height` box while the camera sits at `altitude`. The fit changes the lens,
 * not the sphere, so the globe is the same size on every step and only its framing moves.
 */
export function fovForDisc(width: number, height: number, altitude: number): number {
  const shorter = Math.min(width, height);
  if (!(shorter > 0)) {
    return BASE_FOV_DEG;
  }
  const distance = 1 + Math.max(0, altitude);
  const diameter = DISC_SHARE * shorter;
  return (2 * Math.atan(height / (diameter * Math.sqrt(distance * distance - 1)))) / DEG;
}

export interface FramedView {
  lat: number;
  lon: number;
  altitude: number;
  /** Angle, in degrees, from the centre to the farthest framed place. */
  capDeg: number;
  /** Fraction of the disc radius the farthest place sits at. */
  fill: number;
}

/**
 * The view for a set of places: centred on their centroid (latitude clamped), with the altitude
 * that brings the farthest place to FILL_TARGET of the disc. Null for no places.
 */
export function frameView(points: readonly GeoPosition[]): FramedView | null {
  const centroid = sphereCentroid(points);
  if (centroid === null) {
    return null;
  }
  const centre = { lat: clampCentreLat(centroid.lat), lon: centroid.lon };
  const capDeg = points.reduce((max, point) => Math.max(max, greatCircleAngle(centre, point)), 0);
  const altitude = altitudeForFill(capDeg + FRAME_MARGIN_DEG);
  return {
    ...centre,
    altitude,
    capDeg,
    fill: discFraction(capDeg, altitude),
  };
}
