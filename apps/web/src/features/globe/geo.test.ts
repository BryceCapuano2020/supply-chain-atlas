import { describe, expect, it } from 'vitest';

import { greatCircleAngle, type GeoPosition } from '../../data';

import { focalLengthPx, horizonCrossing, silhouetteRadiusPx, visibleCapDeg } from './geo';

const SAN_FRANCISCO: GeoPosition = { lat: 37.7749, lon: -122.4194 };

describe('silhouette radius', () => {
  it('converts a vertical field of view into a focal length in px', () => {
    expect(focalLengthPx(600, 90)).toBeCloseTo(300, 6);
  });

  it('gives r = f * R / sqrt(d^2 - R^2)', () => {
    const focal = focalLengthPx(600, 50);
    // d = 2R: the silhouette sits at tan(alpha) = 1/sqrt(3) from the axis, so r = f / sqrt(3).
    expect(silhouetteRadiusPx(100, 200, focal)).toBeCloseTo(focal / Math.sqrt(3), 6);
  });

  it('is null when the camera is inside the sphere', () => {
    expect(silhouetteRadiusPx(100, 100, 500)).toBeNull();
    expect(silhouetteRadiusPx(100, 50, 500)).toBeNull();
  });
});

describe('horizonCrossing', () => {
  const centre = { lat: 20, lon: 120 };

  it('finds the point where a path leaves the cap, on its edge', () => {
    const crossing = horizonCrossing(centre, SAN_FRANCISCO, centre, 40);
    expect(crossing).not.toBeNull();
    expect(greatCircleAngle(centre, crossing ?? centre)).toBeCloseTo(40, 1);
  });

  it('is null when both ends are inside the cap, or both outside', () => {
    expect(horizonCrossing(centre, { lat: 25, lon: 125 }, centre, 40)).toBeNull();
    expect(horizonCrossing(SAN_FRANCISCO, { lat: -40, lon: -60 }, centre, 40)).toBeNull();
  });
});

describe('visibleCapDeg', () => {
  it('is 60 degrees for a camera 1 radius off the surface and grows with altitude', () => {
    expect(visibleCapDeg(1)).toBeCloseTo(60, 6);
    expect(visibleCapDeg(3)).toBeGreaterThan(visibleCapDeg(1.5));
    expect(visibleCapDeg(0)).toBeCloseTo(0, 6);
  });
});
