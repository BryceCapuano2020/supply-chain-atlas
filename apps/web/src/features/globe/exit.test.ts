import { describe, expect, it } from 'vitest';

import { fitExitTag, leavingPoint, type PathSample } from './exit';

describe('leavingPoint', () => {
  it('finds where a path leaves the plate after being inside, by bisection', () => {
    // Inside until t = 0.4, then outside. Its position moves along x.
    const sample = (t: number): PathSample => ({ x: 100 + 400 * t, y: 50, inside: t < 0.4 });
    const leaving = leavingPoint(sample);
    expect(leaving).not.toBeNull();
    expect(leaving?.t).toBeCloseTo(0.4, 4);
    expect(leaving?.x).toBeCloseTo(260, 2);
  });

  it('is null for a path that is never inside, or that never leaves', () => {
    expect(leavingPoint(() => ({ x: 0, y: 0, inside: false }))).toBeNull();
    expect(leavingPoint(() => ({ x: 0, y: 0, inside: true }))).toBeNull();
  });

  it('finds the first exit, when a path leaves and comes back', () => {
    const sample = (t: number): PathSample => ({
      x: t,
      y: 0,
      inside: t < 0.2 || t > 0.6,
    });
    expect(leavingPoint(sample)?.t).toBeCloseTo(0.2, 4);
  });
});

describe('fitExitTag', () => {
  const limb = { cx: 251.5, cy: 240, r: 236 };

  it('places the tag at the leaving point when there is room inside the plate and the limb', () => {
    // A leaving point well inside the disc, away from the edges and the labels.
    const point = (t: number) => ({ x: 251.5 + 60 * t, y: 240 });
    const fit = fitExitTag(
      point,
      1,
      { width: 120, height: 18 },
      {
        width: 503,
        height: 480,
        limb,
        avoid: [],
      },
    );
    expect(fit).not.toBeNull();
    expect(fit?.left).toBeCloseTo(311.5 - 60, 6);
    expect(fit?.top).toBeCloseTo(231, 6);
  });

  it('moves a tag that would cross the limb back inside it, so it never sits on the limb line', () => {
    // The path leaves at the limb, on the right of the disc.
    const point = (t: number) => ({ x: 251.5 + 235 * t, y: 240 });
    const fit = fitExitTag(
      point,
      1,
      { width: 120, height: 18 },
      {
        width: 503,
        height: 480,
        limb,
        avoid: [],
      },
    );
    expect(fit).not.toBeNull();
    const right = (fit?.left ?? 0) + 120;
    const top = fit?.top ?? 0;
    const corners = [
      [fit?.left ?? 0, top],
      [right, top],
      [fit?.left ?? 0, top + 18],
      [right, top + 18],
    ];
    for (const [x = 0, y = 0] of corners) {
      expect(Math.hypot(x - limb.cx, y - limb.cy)).toBeLessThanOrEqual(limb.r - 4);
    }
  });

  it('keeps clear of a placed label', () => {
    const point = (t: number) => ({ x: 251.5 + 100 * t, y: 240 });
    const avoid = [{ left: 380, top: 225, right: 460, bottom: 255 }];
    const fit = fitExitTag(
      point,
      1,
      { width: 120, height: 18 },
      {
        width: 503,
        height: 480,
        limb,
        avoid,
      },
    );
    expect(fit).not.toBeNull();
    const left = fit?.left ?? 0;
    const top = fit?.top ?? 0;
    const overlaps = left < 460 + 4 && left + 120 + 4 > 380 && top < 255 + 4 && top + 18 + 4 > 225;
    expect(overlaps).toBe(false);
  });

  it('is null when no spot on the path has room', () => {
    const point = () => ({ x: 251.5, y: 240 });
    const avoid = [{ left: 0, top: 0, right: 503, bottom: 480 }];
    expect(
      fitExitTag(point, 1, { width: 120, height: 18 }, { width: 503, height: 480, limb, avoid }),
    ).toBeNull();
  });
});
