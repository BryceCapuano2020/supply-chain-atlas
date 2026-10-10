export interface GeoPosition {
  lat: number;
  lon: number;
}

const DEG = Math.PI / 180;

/** Wraps a longitude into [-180, 180). */
export function normalizeLon(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

function toUnitVector({ lat, lon }: GeoPosition): [number, number, number] {
  const phi = lat * DEG;
  const lambda = lon * DEG;
  return [Math.cos(phi) * Math.cos(lambda), Math.cos(phi) * Math.sin(lambda), Math.sin(phi)];
}

function fromUnitVector([x, y, z]: readonly [number, number, number]): GeoPosition {
  return {
    lat: Math.atan2(z, Math.hypot(x, y)) / DEG,
    lon: normalizeLon(Math.atan2(y, x) / DEG),
  };
}

/** Central angle between two points on the sphere, in degrees (haversine). */
export function greatCircleAngle(a: GeoPosition, b: GeoPosition): number {
  const phi1 = a.lat * DEG;
  const phi2 = b.lat * DEG;
  const dPhi = phi2 - phi1;
  const dLambda = (b.lon - a.lon) * DEG;
  const h = Math.sin(dPhi / 2) ** 2 + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
  return (2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))) / DEG;
}

/**
 * Point a fraction `t` (0..1) of the way along the great circle from `a` to `b`.
 * Interpolates on the unit sphere (slerp), so the path follows the arc and never
 * jumps across the antimeridian. Longitudes in the result are normalised.
 */
export function greatCircleInterpolate(a: GeoPosition, b: GeoPosition, t: number): GeoPosition {
  const va = toUnitVector(a);
  const vb = toUnitVector(b);
  const dot = Math.min(1, Math.max(-1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]));
  const omega = Math.acos(dot);
  const sinOmega = Math.sin(omega);
  if (sinOmega < 1e-9) {
    return t < 0.5
      ? { lat: a.lat, lon: normalizeLon(a.lon) }
      : { lat: b.lat, lon: normalizeLon(b.lon) };
  }
  const wa = Math.sin((1 - t) * omega) / sinOmega;
  const wb = Math.sin(t * omega) / sinOmega;
  return fromUnitVector([
    wa * va[0] + wb * vb[0],
    wa * va[1] + wb * vb[1],
    wa * va[2] + wb * vb[2],
  ]);
}

/** Destination reached from `origin` along `bearingDeg` (clockwise from north) after `angularDeg`. */
export function destinationPoint(
  origin: GeoPosition,
  bearingDeg: number,
  angularDeg: number,
): GeoPosition {
  const phi1 = origin.lat * DEG;
  const lambda1 = origin.lon * DEG;
  const theta = bearingDeg * DEG;
  const delta = angularDeg * DEG;
  const sinPhi2 =
    Math.sin(phi1) * Math.cos(delta) + Math.cos(phi1) * Math.sin(delta) * Math.cos(theta);
  const phi2 = Math.asin(Math.min(1, Math.max(-1, sinPhi2)));
  const lambda2 =
    lambda1 +
    Math.atan2(
      Math.sin(theta) * Math.sin(delta) * Math.cos(phi1),
      Math.cos(delta) - Math.sin(phi1) * sinPhi2,
    );
  return { lat: phi2 / DEG, lon: normalizeLon(lambda2 / DEG) };
}

/**
 * Centre of mass of points on the unit sphere: the average of their unit vectors, projected
 * back to the surface. Averaging latitude and longitude instead would put points either side
 * of the antimeridian on the wrong side of the globe.
 * Returns null for an empty list. For exactly opposing points the first point is returned.
 */
export function sphereCentroid(points: readonly GeoPosition[]): GeoPosition | null {
  const first = points[0];
  if (first === undefined) {
    return null;
  }
  let x = 0;
  let y = 0;
  let z = 0;
  for (const point of points) {
    const [px, py, pz] = toUnitVector(point);
    x += px;
    y += py;
    z += pz;
  }
  const length = Math.hypot(x, y, z);
  if (length < 1e-9) {
    return { lat: first.lat, lon: normalizeLon(first.lon) };
  }
  return fromUnitVector([x / length, y / length, z / length]);
}

/** Focal length in px of a perspective camera with vertical field of view `fovDeg`. */
export function focalLengthPx(viewportHeightPx: number, fovDeg: number): number {
  return viewportHeightPx / 2 / Math.tan((fovDeg * DEG) / 2);
}

/**
 * Screen radius in px of a sphere's silhouette, seen from `distance` with the sphere centred on
 * the optical axis. The rim lies on a plane R^2/d from the centre and (d^2 - R^2)/d from the
 * camera, so r = f * R / sqrt(d^2 - R^2). Null when the camera is inside the sphere.
 */
export function silhouetteRadiusPx(
  globeRadius: number,
  distance: number,
  focalPx: number,
): number | null {
  const gap = distance * distance - globeRadius * globeRadius;
  if (gap <= 0) {
    return null;
  }
  return (focalPx * globeRadius) / Math.sqrt(gap);
}

/** Mean radius of the Earth in kilometres (IUGG). */
export const EARTH_RADIUS_KM = 6371.0088;

/** Straight-line distance over the surface of the Earth, in kilometres (great circle, not a route). */
export function distanceKm(a: GeoPosition, b: GeoPosition): number {
  return greatCircleAngle(a, b) * DEG * EARTH_RADIUS_KM;
}

/**
 * Angular radius, in degrees, of the cap of the globe a camera at `altitude` (in globe radii above
 * the surface) can see. Points beyond it are on the far side of the limb.
 */
export function visibleCapDeg(altitude: number): number {
  return Math.acos(1 / (1 + Math.max(0, altitude))) / DEG;
}

/**
 * Where the great circle from `from` to `to` crosses the edge of the cap of `capDeg` around
 * `centre`, for a path that starts inside the cap and ends outside it. Null otherwise. This is
 * where a path runs over the limb of the globe.
 */
export function horizonCrossing(
  from: GeoPosition,
  to: GeoPosition,
  centre: GeoPosition,
  capDeg: number,
): GeoPosition | null {
  if (greatCircleAngle(centre, from) >= capDeg || greatCircleAngle(centre, to) < capDeg) {
    return null;
  }
  let inside = 0;
  let outside = 1;
  for (let step = 0; step < 50; step += 1) {
    const middle = (inside + outside) / 2;
    if (greatCircleAngle(centre, greatCircleInterpolate(from, to, middle)) < capDeg) {
      inside = middle;
    } else {
      outside = middle;
    }
  }
  return greatCircleInterpolate(from, to, inside);
}
