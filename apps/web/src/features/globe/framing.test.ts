import { describe, expect, it } from 'vitest';

import { greatCircleAngle } from '../../data';

import {
  altitudeForFill,
  BASE_FOV_DEG,
  clampCentreLat,
  discFraction,
  DISC_SHARE,
  FILL_TARGET,
  fovForDisc,
  frameView,
  MAX_ALTITUDE,
  MIN_ALTITUDE,
} from './framing';
import { visibleCapDeg } from './geo';

const DEG = Math.PI / 180;

/** The diameter in px of the sphere in a box `height` px tall, seen from `altitude`, with `fov` degrees. */
function diameterPx(height: number, fovDeg: number, altitude: number): number {
  const distance = 1 + altitude;
  return height / (Math.tan((fovDeg * DEG) / 2) * Math.sqrt(distance * distance - 1));
}

describe('discFraction', () => {
  it('is zero at the centre of the view', () => {
    expect(discFraction(0, MIN_ALTITUDE)).toBe(0);
  });

  it('is one at the limb', () => {
    const limb = visibleCapDeg(MIN_ALTITUDE);
    expect(discFraction(limb - 1e-4, MIN_ALTITUDE)).toBeCloseTo(1, 2);
  });

  it('grows with the angle from the centre, and is infinite past the horizon', () => {
    const near = discFraction(10, MIN_ALTITUDE);
    const far = discFraction(40, MIN_ALTITUDE);
    expect(far).toBeGreaterThan(near);
    expect(discFraction(visibleCapDeg(MIN_ALTITUDE) + 1, MIN_ALTITUDE)).toBe(
      Number.POSITIVE_INFINITY,
    );
  });

  it('falls as the camera pulls back, so a farther camera packs the places nearer the centre', () => {
    expect(discFraction(30, 3)).toBeLessThan(discFraction(30, MIN_ALTITUDE));
  });
});

describe('altitudeForFill', () => {
  it('keeps the closest zoom for a single place, so it never fills the disc', () => {
    expect(altitudeForFill(0)).toBe(MIN_ALTITUDE);
    expect(altitudeForFill(8)).toBe(MIN_ALTITUDE);
  });

  it('brings a mid-sized cap to the target share of the disc', () => {
    const altitude = altitudeForFill(38);
    expect(altitude).toBeGreaterThan(MIN_ALTITUDE);
    expect(discFraction(38, altitude)).toBeCloseTo(FILL_TARGET, 3);
  });

  it('stays at the farthest zoom for a cap too wide to reach the target', () => {
    expect(altitudeForFill(60)).toBe(MAX_ALTITUDE);
  });
});

describe('fovForDisc', () => {
  it('keeps the sphere at the disc share of the shorter side, whatever the altitude', () => {
    for (const altitude of [MIN_ALTITUDE, 2.5, 5]) {
      const fov = fovForDisc(592, 480, altitude);
      expect(diameterPx(480, fov, altitude)).toBeCloseTo(DISC_SHARE * 480, 3);
    }
  });

  it('uses the shorter side, so a tall box is limited by its width', () => {
    const fov = fovForDisc(300, 600, MIN_ALTITUDE);
    expect(diameterPx(600, fov, MIN_ALTITUDE)).toBeCloseTo(DISC_SHARE * 300, 3);
  });

  it('is the globe default at the closest zoom in a square box', () => {
    expect(fovForDisc(480, 480, MIN_ALTITUDE)).toBeCloseTo(BASE_FOV_DEG, 0);
  });

  it('gives a sphere of at least 470 px in the 1440 by 900 stage (a 480 px globe box)', () => {
    const fov = fovForDisc(592, 480, MIN_ALTITUDE);
    expect(diameterPx(480, fov, MIN_ALTITUDE)).toBeGreaterThanOrEqual(470);
  });
});

describe('clampCentreLat', () => {
  it('never centres a view above 60 degrees north or south', () => {
    expect(clampCentreLat(85)).toBe(60);
    expect(clampCentreLat(-88)).toBe(-60);
    expect(clampCentreLat(10)).toBe(10);
  });
});

describe('frameView', () => {
  it('returns null for no places', () => {
    expect(frameView([])).toBeNull();
  });

  it('centres a single place on itself, with nothing to spread', () => {
    const view = frameView([{ lat: 22.5, lon: 114 }]);
    expect(view?.lat).toBeCloseTo(22.5, 6);
    expect(view?.lon).toBeCloseTo(114, 6);
    expect(view?.capDeg).toBeCloseTo(0, 6);
    expect(view?.fill).toBeCloseTo(0, 6);
  });

  it('keeps every framed place inside the cap around the centre', () => {
    const places = [
      { lat: 39.3, lon: 117.4 },
      { lat: 1.35, lon: 103.8 },
      { lat: 34.6, lon: 135.5 },
    ];
    const view = frameView(places);
    expect(view).not.toBeNull();
    for (const place of places) {
      expect(
        greatCircleAngle({ lat: view?.lat ?? 0, lon: view?.lon ?? 0 }, place),
      ).toBeLessThanOrEqual((view?.capDeg ?? 0) + 1e-6);
    }
  });

  it('centres a polar cluster no higher than 60 degrees', () => {
    const view = frameView([
      { lat: 84, lon: 10 },
      { lat: 80, lon: 100 },
    ]);
    expect(Math.abs(view?.lat ?? 90)).toBeLessThanOrEqual(60);
  });

  it('frames a mid-sized cluster with its farthest place near the target share of the disc', () => {
    const view = frameView([
      { lat: 13.7, lon: 121 },
      { lat: 1.35, lon: 103.8 },
      { lat: 22.5, lon: 114 },
    ]);
    expect(view).not.toBeNull();
    expect(view?.fill ?? 1).toBeLessThanOrEqual(FILL_TARGET + 0.02);
  });
});

describe('frameView edge cases', () => {
  it('frames a single point at the closest zoom, with no spread around it', () => {
    expect(frameView([{ lat: 0, lon: 0 }])).toMatchObject({
      lat: 0,
      lon: 0,
      capDeg: 0,
      altitude: MIN_ALTITUDE,
    });
  });

  it('gives up on antipodal points: the cap is the whole globe, so the view sits at the farthest zoom', () => {
    const view = frameView([
      { lat: 0, lon: 0 },
      { lat: 0, lon: 180 },
    ]);
    expect(view?.capDeg).toBeCloseTo(180, 5);
    expect(view?.altitude).toBe(MAX_ALTITUDE);
  });

  it('keeps a polar place inside the centre band, with the pole at the edge of the cap', () => {
    const view = frameView([{ lat: 90, lon: 0 }]);
    expect(view?.lat).toBe(60);
    expect(view?.capDeg).toBeCloseTo(30, 5);
  });

  it('centres across the antimeridian rather than averaging the longitudes', () => {
    const view = frameView([
      { lat: 0, lon: 179 },
      { lat: 0, lon: -179 },
    ]);
    expect(Math.abs(view?.lon ?? 0)).toBeGreaterThan(179);
    expect(view?.capDeg).toBeLessThan(2);
  });
});
