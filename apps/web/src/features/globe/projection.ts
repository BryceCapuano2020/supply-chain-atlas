import { geoOrthographic, type GeoProjection } from 'd3-geo';

import { DEG } from '../../data';

import { DISC_SHARE } from './framing';

import type { CameraView } from './camera';
import type { GlobeProjection } from './types';

export interface PlateSize {
  width: number;
  height: number;
}

/** Radius of the sphere in px at `zoom`. The sphere fills DISC_SHARE of the shorter side at zoom 1. */
export function sphereRadiusPx(size: PlateSize, zoom: number): number {
  return (Math.min(size.width, size.height) / 2) * DISC_SHARE * zoom;
}

/**
 * Where a point lands under the orthographic projection of the view, in px of the plate. `visible`
 * is true on the near side and inside the plate. The formula is the one d3-geo uses, written out, so
 * labels, marks and the hit test read the same positions the paths are drawn at.
 */
export function screenPoint(
  view: CameraView,
  size: PlateSize,
  lat: number,
  lon: number,
): GlobeProjection {
  const radius = sphereRadiusPx(size, view.zoom);
  const phi0 = view.lat * DEG;
  const phi = lat * DEG;
  const dLambda = (lon - view.lon) * DEG;
  const cosAngle =
    Math.sin(phi0) * Math.sin(phi) + Math.cos(phi0) * Math.cos(phi) * Math.cos(dLambda);
  const x = size.width / 2 + radius * Math.cos(phi) * Math.sin(dLambda);
  const y =
    size.height / 2 -
    radius * (Math.cos(phi0) * Math.sin(phi) - Math.sin(phi0) * Math.cos(phi) * Math.cos(dLambda));
  const facing = Math.max(-1, Math.min(1, cosAngle));
  const inside = x >= 0 && x <= size.width && y >= 0 && y <= size.height;
  return { x, y, facing, visible: facing > 0 && inside };
}

/**
 * The d3 orthographic projection of the view, for drawing paths. Its clip angle is the limb, so a
 * path that runs to the far side ends cleanly at the limb. The clip extent is the plate, so a sphere
 * larger than the plate costs no time drawing what cannot be seen.
 */
export function pathProjection(view: CameraView, size: PlateSize): GeoProjection {
  return geoOrthographic()
    .rotate([-view.lon, -view.lat, 0])
    .scale(sphereRadiusPx(size, view.zoom))
    .translate([size.width / 2, size.height / 2])
    .clipAngle(90)
    .clipExtent([
      [0, 0],
      [size.width, size.height],
    ])
    .precision(0.25);
}
