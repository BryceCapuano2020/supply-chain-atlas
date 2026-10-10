import { fovForDisc } from './framing';
import { focalLengthPx, silhouetteRadiusPx } from './geo';

import type { GlobeProjection } from './types';
import type { GlobeMethods } from 'react-globe.gl';
import type { PerspectiveCamera } from 'three';

export interface StageSize {
  width: number;
  height: number;
}

/** Where a point of the globe lands on screen, in px of the globe container, and whether it faces the viewer. */
export function projectToScreen(globe: GlobeMethods, lat: number, lon: number): GlobeProjection {
  const center = globe.getCoords(lat, lon, 0);
  const camera = globe.camera().position;
  const radius = globe.getGlobeRadius();
  const dot = camera.x * center.x + camera.y * center.y + camera.z * center.z;
  const visible = dot > radius * radius;
  const facing = dot / (Math.hypot(camera.x, camera.y, camera.z) * Math.max(radius, 1e-9));
  const screen = globe.getScreenCoords(lat, lon, 0);
  return { x: screen.x, y: screen.y, visible, facing: Math.max(-1, Math.min(1, facing)) };
}

export interface Lens {
  /** Camera height above the surface, in globe radii. */
  altitude: number;
  /** Silhouette radius of the sphere in px, or null when the camera is inside it. */
  radius: number | null;
}

/**
 * Sets the lens so the sphere keeps its size on screen whatever the camera distance, then reads the
 * sphere's silhouette. The fit changes the lens, not the sphere (framing.ts).
 */
export function fitLens(globe: GlobeMethods, size: StageSize): Lens {
  const camera = globe.camera() as PerspectiveCamera;
  const radiusUnits = globe.getGlobeRadius();
  const distance = camera.position.length();
  const altitude = Math.max(0, distance / radiusUnits - 1);
  const fov = fovForDisc(size.width, size.height, altitude);
  if (Math.abs(camera.fov - fov) > 0.005) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  const radius = silhouetteRadiusPx(radiusUnits, distance, focalLengthPx(size.height, camera.fov));
  return { altitude, radius };
}

export function clampedPixelRatio(maximum: number): number {
  return Math.min(maximum, window.devicePixelRatio || 1);
}
