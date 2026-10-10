import { DEG, greatCircleAngle, greatCircleInterpolate, type GeoPosition } from '../../data';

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
