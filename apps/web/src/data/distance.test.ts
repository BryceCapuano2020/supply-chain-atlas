import { describe, expect, it } from 'vitest';

import {
  destinationPoint,
  distanceKm,
  greatCircleAngle,
  greatCircleInterpolate,
  normalizeLon,
  sphereCentroid,
} from './distance';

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

describe('distanceKm', () => {
  it('matches known city pairs to within a few kilometres', () => {
    const sanFrancisco = { lat: 37.7749, lon: -122.4194 };
    const newYork = { lat: 40.7128, lon: -74.006 };
    const london = { lat: 51.5074, lon: -0.1278 };
    const paris = { lat: 48.8566, lon: 2.3522 };
    const tokyo = { lat: 35.6762, lon: 139.6503 };
    expect(distanceKm(sanFrancisco, newYork)).toBeGreaterThan(4120);
    expect(distanceKm(sanFrancisco, newYork)).toBeLessThan(4140);
    expect(distanceKm(london, paris)).toBeGreaterThan(338);
    expect(distanceKm(london, paris)).toBeLessThan(348);
    expect(distanceKm(sanFrancisco, tokyo)).toBeGreaterThan(8230);
    expect(distanceKm(sanFrancisco, tokyo)).toBeLessThan(8300);
  });

  it('is zero for the same place and symmetric', () => {
    const a = { lat: 22.5431, lon: 114.0579 };
    const b = { lat: 1.3521, lon: 103.8198 };
    expect(distanceKm(a, a)).toBeCloseTo(0, 6);
    expect(distanceKm(a, b)).toBeCloseTo(distanceKm(b, a), 6);
  });

  it('spans half the circumference between antipodes', () => {
    const half = Math.PI * 6371.0088;
    expect(distanceKm({ lat: 0, lon: 0 }, { lat: 0, lon: 180 })).toBeCloseTo(half, 0);
  });
});
