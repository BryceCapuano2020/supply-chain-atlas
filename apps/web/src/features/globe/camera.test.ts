import { describe, expect, it } from 'vitest';

import { CameraAnimator, easeInOutCubic, lonDelta, viewAt, wrapLon } from './camera';

const WHOLE = { lat: 12, lon: 100, zoom: 1 };
const CLOSE = { lat: 22, lon: 114, zoom: 6 };

describe('wrapLon and lonDelta', () => {
  it('wraps a longitude into [-180, 180)', () => {
    expect(wrapLon(190)).toBe(-170);
    expect(wrapLon(-180)).toBe(-180);
    expect(wrapLon(180)).toBe(-180);
    expect(wrapLon(45)).toBe(45);
  });

  it('turns the short way round the antimeridian', () => {
    expect(lonDelta(170, -170)).toBeCloseTo(20, 9);
    expect(lonDelta(-170, 170)).toBeCloseTo(-20, 9);
    expect(lonDelta(10, 40)).toBeCloseTo(30, 9);
  });
});

describe('easeInOutCubic', () => {
  it('starts at 0, ends at 1, is half way at the middle, and is clamped outside [0, 1]', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 9);
    expect(easeInOutCubic(-1)).toBe(0);
    expect(easeInOutCubic(2)).toBe(1);
  });

  it('is slow at both ends', () => {
    expect(easeInOutCubic(0.1)).toBeLessThan(0.1);
    expect(easeInOutCubic(0.9)).toBeGreaterThan(0.9);
  });
});

describe('viewAt', () => {
  it('moves longitude the short way and interpolates zoom on a ratio', () => {
    const middle = viewAt({ lat: 0, lon: 170, zoom: 1 }, { lat: 0, lon: -170, zoom: 4 }, 0.5);
    expect(Math.abs(middle.lon)).toBeCloseTo(180, 6);
    expect(middle.zoom).toBeCloseTo(2, 6);
  });

  it('is the start at 0 and the end at 1', () => {
    expect(viewAt(WHOLE, CLOSE, 0)).toEqual(WHOLE);
    const end = viewAt(WHOLE, CLOSE, 1);
    expect(end.lat).toBeCloseTo(CLOSE.lat, 9);
    expect(end.lon).toBeCloseTo(CLOSE.lon, 9);
    expect(end.zoom).toBeCloseTo(CLOSE.zoom, 9);
  });
});

describe('CameraAnimator', () => {
  it('holds its view until a move is set', () => {
    const camera = new CameraAnimator(WHOLE);
    expect(camera.value(0)).toEqual(WHOLE);
    expect(camera.moving(0)).toBe(false);
  });

  it('eases to a new target over the duration, and lands on it', () => {
    const camera = new CameraAnimator(WHOLE);
    camera.retarget(CLOSE, 1000, 700);
    expect(camera.moving(1000)).toBe(true);
    expect(camera.value(1000).zoom).toBeCloseTo(WHOLE.zoom, 9);
    expect(camera.value(1350).zoom).toBeGreaterThan(WHOLE.zoom);
    expect(camera.value(1350).zoom).toBeLessThan(CLOSE.zoom);
    expect(camera.value(1700)).toEqual(CLOSE);
    expect(camera.moving(1700)).toBe(false);
  });

  it('moves at once for a zero duration', () => {
    const camera = new CameraAnimator(WHOLE);
    camera.retarget(CLOSE, 0, 0);
    expect(camera.value(0)).toEqual(CLOSE);
    expect(camera.moving(0)).toBe(false);
  });

  it('starts an interrupted move from where the camera is, not from where it began', () => {
    const camera = new CameraAnimator(WHOLE);
    camera.retarget(CLOSE, 0, 700);
    const midway = camera.value(350);
    camera.retarget(WHOLE, 350, 700);
    expect(camera.value(350).zoom).toBeCloseTo(midway.zoom, 9);
    expect(camera.value(1050)).toEqual(WHOLE);
  });

  it('settles on a view with no move, for turning by hand', () => {
    const camera = new CameraAnimator(WHOLE);
    camera.retarget(CLOSE, 0, 700);
    camera.settle({ lat: 5, lon: 5, zoom: 2 });
    expect(camera.moving(10)).toBe(false);
    expect(camera.value(10)).toEqual({ lat: 5, lon: 5, zoom: 2 });
  });
});
