import type { GeoPosition } from './geo';

const DEG = Math.PI / 180;

/** Vertical field of view of the globe camera (globe.gl default). */
const CAMERA_FOV_DEG = 50;
/** Share of the half-frame the outermost point may reach. Keeps dots off the edge and clear of labels. */
const FRAME_FILL = 0.85;
const MEB_ITERATIONS = 1000;

export interface FitOptions {
  /** Largest angular radius, in degrees, of the cap that must hold the points. */
  maxRadiusDeg?: number;
  minAltitude?: number;
  maxAltitude?: number;
}

export interface ViewFit {
  lat: number;
  lon: number;
  /** Camera distance above the surface, in globe radii. */
  altitude: number;
  /** Radius of the cap, in degrees, that the included points fill. */
  radiusDeg: number;
  /** How many leading points were framed. Points past this were dropped to fit. */
  included: number;
}

const DEFAULTS: Required<FitOptions> = {
  maxRadiusDeg: 70,
  minAltitude: 1.8,
  maxAltitude: 3,
};

type Vec = readonly [number, number, number];

function toVector({ lat, lon }: GeoPosition): Vec {
  const phi = lat * DEG;
  const lambda = lon * DEG;
  return [Math.cos(phi) * Math.cos(lambda), Math.cos(phi) * Math.sin(lambda), Math.sin(phi)];
}

function toPosition([x, y, z]: Vec): GeoPosition {
  const length = Math.hypot(x, y, z);
  const ux = x / length;
  const uy = y / length;
  const uz = z / length;
  return {
    lat: Math.asin(Math.min(1, Math.max(-1, uz))) / DEG,
    lon: ((((Math.atan2(uy, ux) / DEG + 180) % 360) + 360) % 360) - 180,
  };
}

function angleBetween(a: Vec, b: Vec): number {
  const dot = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  return Math.acos(dot) / DEG;
}

/**
 * Centre and radius (degrees) of an approximately smallest cap around the points. The centre
 * moves toward the farthest point each step (Badoiu and Clarkson), keeping the best seen.
 */
function smallestCap(points: readonly Vec[]): { centre: Vec; radiusDeg: number } {
  let sum: [number, number, number] = [0, 0, 0];
  for (const point of points) {
    sum = [sum[0] + point[0], sum[1] + point[1], sum[2] + point[2]];
  }
  let centre = toVector(toPosition(sum));
  let best = { centre, radiusDeg: maxAngle(centre, points) };

  for (let step = 1; step <= MEB_ITERATIONS; step += 1) {
    let far = points[0] ?? centre;
    let farAngle = -1;
    for (const point of points) {
      const angle = angleBetween(centre, point);
      if (angle > farAngle) {
        farAngle = angle;
        far = point;
      }
    }
    const weight = 1 / (step + 1);
    centre = toVector(
      toPosition([
        centre[0] + (far[0] - centre[0]) * weight,
        centre[1] + (far[1] - centre[1]) * weight,
        centre[2] + (far[2] - centre[2]) * weight,
      ]),
    );
    const radiusDeg = maxAngle(centre, points);
    if (radiusDeg < best.radiusDeg) {
      best = { centre, radiusDeg };
    }
  }
  return best;
}

function maxAngle(centre: Vec, points: readonly Vec[]): number {
  return points.reduce((max, point) => Math.max(max, angleBetween(centre, point)), 0);
}

/**
 * Camera distance (globe radii) at which a cap of `radiusDeg` around the view centre fits the
 * frame. A point at angle t from the centre lands at sin(t) / (d - cos(t)) in units of the
 * half-frame, scaled by the fov. The rim of a cap projects to a circle, so the outermost point
 * decides. The camera must also stay above the horizon of that rim.
 */
function distanceForRadius(radiusDeg: number): number {
  const t = radiusDeg * DEG;
  const k = FRAME_FILL * Math.tan((CAMERA_FOV_DEG / 2) * DEG);
  const framed = Math.cos(t) + Math.sin(t) / k;
  const horizon = (1 / Math.cos(t)) * 1.05;
  return Math.max(framed, horizon);
}

/**
 * Point of view for a set of places. Points are given in priority order: the fit keeps the
 * first ones and drops from the end when they cannot all fit inside `maxRadiusDeg` (the far
 * side of the globe is never framed). Returns null for an empty list.
 *
 * Put the upstream places first and the purchase place last, so a far-away purchase point is
 * the one that gives way.
 */
export function fitView(points: readonly GeoPosition[], options: FitOptions = {}): ViewFit | null {
  const { maxRadiusDeg, minAltitude, maxAltitude } = { ...DEFAULTS, ...options };
  if (points.length === 0) {
    return null;
  }
  const vectors = points.map(toVector);

  let included = vectors.length;
  let cap = smallestCap(vectors);
  while (cap.radiusDeg > maxRadiusDeg && included > 1) {
    included -= 1;
    cap = smallestCap(vectors.slice(0, included));
  }

  const distance = distanceForRadius(cap.radiusDeg);
  const altitude = Math.min(maxAltitude, Math.max(minAltitude, distance - 1));
  const centre = toPosition(cap.centre);
  return {
    lat: centre.lat,
    lon: centre.lon,
    altitude,
    radiusDeg: cap.radiusDeg,
    included,
  };
}

/**
 * Screen position, in units of the half-frame, of a point `angleDeg` from the centre of a view
 * at `altitude`. Used to check a fit. Values under FRAME_FILL are inside the frame.
 */
export function projectedHalfFrame(angleDeg: number, altitude: number): number {
  const t = angleDeg * DEG;
  const d = 1 + altitude;
  const k = Math.tan((CAMERA_FOV_DEG / 2) * DEG);
  const denominator = d - Math.cos(t);
  if (denominator <= 0 || Math.cos(t) <= 1 / d) {
    return Number.POSITIVE_INFINITY;
  }
  return Math.sin(t) / denominator / k;
}
