import { describe, expect, it } from 'vitest';

import { greatCircleAngle } from '../../data';

import {
  clampCentreLat,
  DISC_SHARE,
  FILL_TARGET,
  fillFor,
  frameView,
  FRAME_MARGIN_DEG,
  MAX_CENTRE_LAT,
  MAX_ZOOM,
  MIN_ZOOM,
  zoomForCap,
} from './framing';

describe('zoomForCap', () => {
  it('fills the target share of the half shorter side for a mid-sized cluster', () => {
    const zoom = zoomForCap(30);
    expect(zoom).toBeGreaterThan(MIN_ZOOM);
    expect(zoom).toBeLessThan(MAX_ZOOM);
    expect(fillFor(30, zoom)).toBeCloseTo(FILL_TARGET, 6);
  });

  it('keeps the whole sphere for a cluster that already fills the plate', () => {
    expect(zoomForCap(80)).toBe(MIN_ZOOM);
    expect(zoomForCap(90)).toBe(MIN_ZOOM);
    expect(zoomForCap(150)).toBe(MIN_ZOOM);
  });

  it('zooms in to the most for a single point or a tight pair, and never past it', () => {
    expect(zoomForCap(0)).toBe(MAX_ZOOM);
    expect(zoomForCap(0.2)).toBe(MAX_ZOOM);
  });

  it('zooms in as the cluster tightens', () => {
    expect(zoomForCap(40)).toBeLessThan(zoomForCap(20));
    expect(zoomForCap(20)).toBeLessThan(zoomForCap(10));
  });
});

describe('fillFor', () => {
  it('is the rim of the sphere at the whole-globe zoom, and infinite on the far side', () => {
    expect(fillFor(90, MIN_ZOOM)).toBe(Number.POSITIVE_INFINITY);
    expect(fillFor(0, MIN_ZOOM)).toBe(0);
    expect(fillFor(90 - 1e-9, MIN_ZOOM)).toBeCloseTo(DISC_SHARE, 6);
  });
});

describe('clampCentreLat', () => {
  it('never centres a view above the band a reader can take in at a glance', () => {
    expect(clampCentreLat(80)).toBe(MAX_CENTRE_LAT);
    expect(clampCentreLat(-80)).toBe(-MAX_CENTRE_LAT);
    expect(clampCentreLat(12)).toBe(12);
  });
});

describe('frameView', () => {
  it('returns null for no places', () => {
    expect(frameView([])).toBeNull();
  });

  it('centres a single place on itself, zoomed in to the most', () => {
    const view = frameView([{ lat: 22.5, lon: 114 }]);
    expect(view?.lat).toBeCloseTo(22.5, 9);
    expect(view?.lon).toBeCloseTo(114, 9);
    expect(view?.zoom).toBe(MAX_ZOOM);
    expect(view?.capDeg).toBeCloseTo(0, 9);
  });

  it('frames the farthest place with the margin inside the target fill', () => {
    const points = [
      { lat: 35, lon: 120 },
      { lat: 10, lon: 105 },
      { lat: 25, lon: 130 },
    ];
    const view = frameView(points);
    expect(view).not.toBeNull();
    const centre = { lat: view?.lat ?? 0, lon: view?.lon ?? 0 };
    const farthest = Math.max(...points.map((point) => greatCircleAngle(centre, point)));
    expect(view?.capDeg).toBeCloseTo(farthest, 6);
    expect(view?.zoom).toBeCloseTo(zoomForCap(farthest + FRAME_MARGIN_DEG), 6);
    expect(view?.fill ?? 1).toBeLessThanOrEqual(FILL_TARGET);
  });

  it('keeps a polar cluster centred no higher than the band', () => {
    const view = frameView([
      { lat: 85, lon: 0 },
      { lat: 80, lon: 90 },
    ]);
    expect(Math.abs(view?.lat ?? 0)).toBeLessThanOrEqual(MAX_CENTRE_LAT);
  });

  it('centres across the antimeridian rather than averaging the longitudes', () => {
    const view = frameView([
      { lat: 5, lon: 179 },
      { lat: 5, lon: -179 },
    ]);
    expect(Math.abs(view?.lon ?? 0)).toBeCloseTo(180, 0);
  });
});
