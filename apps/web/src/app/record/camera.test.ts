import { describe, expect, it } from 'vitest';

import { cameraAt, TWEEN_MS } from './camera';

import type { GlobeFocus } from '../../features/globe';

const FIRST: GlobeFocus = { lat: 20, lon: 110, zoom: 2.2, fit: 'fill' };
const SECOND: GlobeFocus = { lat: -4, lon: 102, zoom: 2.6, fit: 'fill' };

describe('cameraAt', () => {
  // A timeline of: title (no globe), who (first), chain (no globe), who (second), closing (whole sphere).
  const focuses: (GlobeFocus | null)[] = [
    null,
    null,
    FIRST,
    null,
    SECOND,
    { lat: 0, lon: 0, zoom: 1, fit: 'sphere' },
  ];

  it('takes 700 ms to travel into a view', () => {
    expect(TWEEN_MS).toBe(700);
  });

  it('starts at the view of the beat before, at the first frame of a beat', () => {
    const camera = cameraAt(focuses, 4, 0);
    expect(camera.from).toEqual(FIRST);
    expect(camera.progress).toBe(0);
  });

  it('is half way through its travel at 350 ms into the beat', () => {
    const camera = cameraAt(focuses, 4, 350);
    expect(camera.from).toEqual(FIRST);
    expect(camera.progress).toBeCloseTo(0.5, 12);
  });

  it('has arrived after the tween, and stays arrived', () => {
    expect(cameraAt(focuses, 4, 700).progress).toBe(1);
    expect(cameraAt(focuses, 4, 5000).progress).toBe(1);
  });

  it('starts from the whole globe when no earlier beat had a globe', () => {
    const camera = cameraAt(focuses, 2, 0);
    expect(camera.from).toBeNull();
    expect(camera.progress).toBe(0);
  });

  it('starts the closing card from the last globe before it, not from a beat with none', () => {
    const camera = cameraAt(focuses, 5, 100);
    expect(camera.from).toEqual(SECOND);
    expect(camera.progress).toBeCloseTo(100 / TWEEN_MS, 12);
  });

  it('is a pure function of time: the same time always gives the same camera', () => {
    expect(cameraAt(focuses, 4, 123)).toEqual(cameraAt(focuses, 4, 123));
  });

  it('never travels past its end or before its start', () => {
    expect(cameraAt(focuses, 4, -50).progress).toBe(0);
    expect(cameraAt(focuses, 4, 10_000).progress).toBe(1);
  });
});
