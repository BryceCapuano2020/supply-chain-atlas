import { describe, expect, it } from 'vitest';
import {
  destinationPoint,
  focalLengthPx,
  greatCircleAngle,
  greatCircleInterpolate,
  horizonCrossing,
  normalizeLon,
  silhouetteRadiusPx,
  sphereCentroid,
} from './geo';

const EHIME = { lat: 33.8417, lon: 132.7657 };
const SAN_FRANCISCO = { lat: 37.7749, lon: -122.4194 };

describe('normalizeLon', () => {
  it('wraps longitudes into [-180, 180)', () => {
    expect(normalizeLon(190)).toBeCloseTo(-170, 10);
    expect(normalizeLon(-190)).toBeCloseTo(170, 10);
    expect(normalizeLon(540)).toBeCloseTo(-180, 10);
    expect(normalizeLon(-180)).toBe(-180);
    expect(normalizeLon(0)).toBe(0);
  });
});

describe('greatCircleAngle', () => {
  it('is zero for identical points', () => {
    expect(greatCircleAngle(EHIME, EHIME)).toBeCloseTo(0, 10);
  });

  it('measures a quarter of the equator as 90 degrees', () => {
    expect(greatCircleAngle({ lat: 0, lon: 0 }, { lat: 0, lon: 90 })).toBeCloseTo(90, 6);
  });

  it('measures Ehime to San Francisco across the Pacific, the short way round', () => {
    // Independent haversine reference: 80.022 degrees, about 8,900 km.
    expect(greatCircleAngle(EHIME, SAN_FRANCISCO)).toBeCloseTo(80.022, 2);
    expect(greatCircleAngle(SAN_FRANCISCO, EHIME)).toBeCloseTo(80.022, 2);
  });
});

describe('greatCircleInterpolate', () => {
  it('returns the end points at t = 0 and t = 1', () => {
    const start = greatCircleInterpolate(EHIME, SAN_FRANCISCO, 0);
    const end = greatCircleInterpolate(EHIME, SAN_FRANCISCO, 1);
    expect(start.lat).toBeCloseTo(EHIME.lat, 6);
    expect(start.lon).toBeCloseTo(EHIME.lon, 6);
    expect(end.lat).toBeCloseTo(SAN_FRANCISCO.lat, 6);
    expect(end.lon).toBeCloseTo(SAN_FRANCISCO.lon, 6);
  });

  it('crosses the antimeridian on the way from Japan to San Francisco', () => {
    // Independent slerp reference: midpoint is 49.77 N, 176.67 W.
    const mid = greatCircleInterpolate(EHIME, SAN_FRANCISCO, 0.5);
    expect(mid.lat).toBeCloseTo(49.768, 2);
    expect(mid.lon).toBeCloseTo(-176.67, 2);
  });

  it('never jumps: consecutive samples stay close, even at the dateline', () => {
    const steps = 400;
    let previous = greatCircleInterpolate(EHIME, SAN_FRANCISCO, 0);
    let sawWestern = false;
    let sawEastern = false;
    for (let i = 1; i <= steps; i += 1) {
      const next = greatCircleInterpolate(EHIME, SAN_FRANCISCO, i / steps);
      let delta = Math.abs(next.lon - previous.lon);
      delta = Math.min(delta, 360 - delta);
      expect(delta).toBeLessThan(1);
      expect(next.lon).toBeGreaterThanOrEqual(-180);
      expect(next.lon).toBeLessThan(180);
      sawEastern ||= next.lon > 170;
      sawWestern ||= next.lon < -170;
      previous = next;
    }
    expect(sawEastern).toBe(true);
    expect(sawWestern).toBe(true);
  });

  it('returns the first point for coincident inputs', () => {
    const point = greatCircleInterpolate(EHIME, EHIME, 0.7);
    expect(point.lat).toBeCloseTo(EHIME.lat, 9);
    expect(point.lon).toBeCloseTo(EHIME.lon, 9);
  });
});

describe('destinationPoint', () => {
  it('moves east along the equator', () => {
    const point = destinationPoint({ lat: 0, lon: 0 }, 90, 90);
    expect(point.lat).toBeCloseTo(0, 6);
    expect(point.lon).toBeCloseTo(90, 6);
  });

  it('moves north from the equator', () => {
    const point = destinationPoint({ lat: 0, lon: 0 }, 0, 10);
    expect(point.lat).toBeCloseTo(10, 6);
    expect(point.lon).toBeCloseTo(0, 6);
  });

  it('wraps over the antimeridian', () => {
    const point = destinationPoint({ lat: 0, lon: 179 }, 90, 2);
    expect(point.lat).toBeCloseTo(0, 6);
    expect(point.lon).toBeCloseTo(-179, 6);
  });
});

describe('sphereCentroid', () => {
  it('returns null for no points', () => {
    expect(sphereCentroid([])).toBeNull();
  });

  it('returns the point itself for a single point', () => {
    const centroid = sphereCentroid([SAN_FRANCISCO]);
    expect(centroid?.lat).toBeCloseTo(SAN_FRANCISCO.lat, 8);
    expect(centroid?.lon).toBeCloseTo(SAN_FRANCISCO.lon, 8);
  });

  it('averages unit vectors, not longitudes, across the antimeridian', () => {
    // Averaging longitudes would give 0 degrees, the far side of the globe.
    const centroid = sphereCentroid([
      { lat: 0, lon: 179 },
      { lat: 0, lon: -179 },
    ]);
    expect(centroid?.lat).toBeCloseTo(0, 6);
    expect(Math.abs(centroid?.lon ?? 0)).toBeCloseTo(180, 6);
  });

  it('is the midpoint of two points on the same parallel', () => {
    const centroid = sphereCentroid([
      { lat: 0, lon: 0 },
      { lat: 0, lon: 90 },
    ]);
    expect(centroid?.lat).toBeCloseTo(0, 6);
    expect(centroid?.lon).toBeCloseTo(45, 6);
  });

  it('falls back to the first point for exactly opposing points', () => {
    const centroid = sphereCentroid([
      { lat: 10, lon: 20 },
      { lat: -10, lon: -160 },
    ]);
    expect(centroid?.lat).toBeCloseTo(10, 6);
    expect(centroid?.lon).toBeCloseTo(20, 6);
  });
});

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
