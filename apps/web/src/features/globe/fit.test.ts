import { describe, expect, it } from 'vitest';
import { greatCircleAngle, type GeoPosition } from './geo';
import { fitView, projectedHalfFrame } from './fit';

// Frame fill used by the fit. A projected point past this would sit at the frame edge.
const FILL = 0.85;

const SAN_FRANCISCO: GeoPosition = { lat: 37.7749, lon: -122.4194 };
const EHIME: GeoPosition = { lat: 33.84, lon: 132.77 };
const SHENZHEN: GeoPosition = { lat: 22.5431, lon: 114.0579 };
const DECATUR: GeoPosition = { lat: 34.6059, lon: -86.9833 };
const CAPE_TOWN: GeoPosition = { lat: -33.9249, lon: 18.4241 };
const SOUTH_POLE: GeoPosition = { lat: -90, lon: 0 };
const ANTIPODE_OF_SHENZHEN: GeoPosition = { lat: -22.5431, lon: -65.9421 };

function assertFramed(
  points: readonly GeoPosition[],
  fit: NonNullable<ReturnType<typeof fitView>>,
): void {
  const centre = { lat: fit.lat, lon: fit.lon };
  for (const point of points) {
    const angle = greatCircleAngle(centre, point);
    expect(angle).toBeLessThanOrEqual(fit.radiusDeg + 1e-6);
    expect(projectedHalfFrame(angle, fit.altitude)).toBeLessThanOrEqual(FILL + 1e-6);
  }
}

describe('fitView', () => {
  it('returns null for no points', () => {
    expect(fitView([])).toBeNull();
  });

  it('frames a single point at the minimum altitude, centred on it', () => {
    const fit = fitView([SAN_FRANCISCO]);
    expect(fit).not.toBeNull();
    expect(fit?.lat).toBeCloseTo(SAN_FRANCISCO.lat, 4);
    expect(fit?.lon).toBeCloseTo(SAN_FRANCISCO.lon, 4);
    expect(fit?.altitude).toBeCloseTo(1.5, 6);
    expect(fit?.radiusDeg).toBeLessThan(1e-3);
  });

  it('keeps every point on the near side and inside the frame across the Pacific', () => {
    const points = [SAN_FRANCISCO, EHIME, SHENZHEN];
    const fit = fitView(points);
    expect(fit?.included).toBe(3);
    if (fit === null) {
      throw new Error('expected a fit');
    }
    assertFramed(points, fit);
  });

  it('centres a Pacific-spanning set on the ocean, not on the average longitude', () => {
    const fit = fitView([SAN_FRANCISCO, EHIME]);
    expect(fit).not.toBeNull();
    // The short way round from San Francisco to Ehime crosses the antimeridian. An average
    // longitude would land near Africa, so the centre must sit well away from 0 degrees.
    expect(Math.abs(fit?.lon ?? 0)).toBeGreaterThan(150);
    // Great circles bulge poleward, so the midpoint sits north of both latitudes.
    expect(fit?.lat ?? 0).toBeGreaterThan(30);
    expect(fit?.lat ?? 0).toBeLessThan(60);
  });

  it('frames close points no wider than spread points, and never closer than the minimum', () => {
    const near = fitView([SHENZHEN, { lat: 22.755, lon: 113.931 }]);
    const far = fitView([SAN_FRANCISCO, EHIME, SHENZHEN, DECATUR]);
    expect(near?.radiusDeg ?? 0).toBeLessThan(far?.radiusDeg ?? 0);
    expect(near?.altitude ?? 0).toBeLessThanOrEqual(far?.altitude ?? 0);
  });

  it('drops points from the end when they cannot all fit, keeping the upstream places first', () => {
    const upstream = [SHENZHEN, EHIME, SAN_FRANCISCO];
    const fit = fitView([...upstream, SOUTH_POLE]);
    expect(fit).not.toBeNull();
    if (fit === null) {
      throw new Error('expected a fit');
    }
    expect(fit.included).toBe(3);
    assertFramed(upstream, fit);
  });

  it('frames every place it keeps and never more than the cap radius', () => {
    const points = [SHENZHEN, EHIME, DECATUR];
    const fit = fitView(points);
    expect(fit).not.toBeNull();
    if (fit === null) {
      throw new Error('expected a fit');
    }
    expect(fit.radiusDeg).toBeLessThanOrEqual(70 + 1e-6);
    assertFramed(points.slice(0, fit.included), fit);
  });

  it('gives way to the far purchase point rather than an upstream place', () => {
    const upstream = [SHENZHEN, EHIME];
    const fit = fitView([...upstream, ANTIPODE_OF_SHENZHEN]);
    expect(fit?.included).toBe(2);
    if (fit === null) {
      throw new Error('expected a fit');
    }
    assertFramed(upstream, fit);
  });

  it('keeps the altitude within the configured bounds', () => {
    const fit = fitView([CAPE_TOWN, EHIME], { minAltitude: 1.5, maxAltitude: 2.2 });
    expect(fit?.altitude ?? 0).toBeGreaterThanOrEqual(1.5);
    expect(fit?.altitude ?? 0).toBeLessThanOrEqual(2.2);
  });
});

describe('projectedHalfFrame', () => {
  it('is zero at the centre and grows toward the rim', () => {
    expect(projectedHalfFrame(0, 2)).toBe(0);
    expect(projectedHalfFrame(20, 2)).toBeLessThan(projectedHalfFrame(40, 2));
  });

  it('is infinite beyond the horizon, so such points are never framed', () => {
    expect(projectedHalfFrame(89, 0.5)).toBe(Number.POSITIVE_INFINITY);
  });
});
