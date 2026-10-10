import { describe, expect, it } from 'vitest';

import { fitFrameToAspect } from './frame';

describe('fitFrameToAspect', () => {
  it('widens a frame that is too tall for the plate, keeping its centre', () => {
    const fitted = fitFrameToAspect({ x: 0, y: 0, width: 100, height: 200 }, 2);
    expect(fitted.width / fitted.height).toBeCloseTo(2, 6);
    expect(fitted.height).toBe(200);
    expect(fitted.x + fitted.width / 2).toBeCloseTo(50, 6);
  });

  it('heightens a frame that is too wide, keeping its centre', () => {
    const fitted = fitFrameToAspect({ x: 10, y: 20, width: 300, height: 100 }, 1);
    expect(fitted.width).toBe(300);
    expect(fitted.height).toBe(300);
    expect(fitted.y + fitted.height / 2).toBeCloseTo(70, 6);
  });

  it('keeps the frame when the plate size is not yet known', () => {
    const frame = { x: 0, y: 0, width: 10, height: 20 };
    expect(fitFrameToAspect(frame, null)).toBe(frame);
    expect(fitFrameToAspect(frame, 0)).toBe(frame);
  });
});
