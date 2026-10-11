import { describe, expect, it } from 'vitest';

import {
  CAMERA_MARGIN_SHARE,
  CAMERA_MIN_WIDTH_SHARE,
  boxOf,
  cameraFrame,
  focusBoxesFor,
  tweenAt,
  unionBoxes,
  type Box,
} from './camera';

const full = { x: 0, y: 0, width: 1400, height: 800 };
const box = (left: number, top: number, width: number, height: number): Box => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

describe('cameraFrame', () => {
  it('is the whole object when no part is active', () => {
    expect(cameraFrame({ full, focus: [], aspect: 1.5 })).toEqual(full);
  });

  it('moves in on a small part, and never shows less than 10 percent of the object width', () => {
    const frame = cameraFrame({ full, focus: [box(600, 300, 60, 80)], aspect: 1.5 });
    expect(frame.width).toBeGreaterThanOrEqual(CAMERA_MIN_WIDTH_SHARE * full.width - 1e-6);
    expect(frame.width).toBeLessThan(full.width);
  });

  it('centres the part in the frame', () => {
    const part = box(600, 300, 60, 80);
    const frame = cameraFrame({ full, focus: [part], aspect: 1.5 });
    const centreX = frame.x + frame.width / 2;
    const centreY = frame.y + frame.height / 2;
    expect(Math.abs(centreX - 630)).toBeLessThan(1);
    expect(Math.abs(centreY - 340)).toBeLessThan(1);
  });

  it('leaves at least the margin share of the frame around the part on every side', () => {
    for (const part of [box(300, 200, 500, 300), box(600, 300, 60, 80), box(0, 0, 40, 40)]) {
      const frame = cameraFrame({ full, focus: [part], aspect: 1.5 });
      const margins = [
        (part.left - frame.x) / frame.width,
        (frame.x + frame.width - part.right) / frame.width,
        (part.top - frame.y) / frame.height,
        (frame.y + frame.height - part.bottom) / frame.height,
      ];
      for (const margin of margins) {
        expect(margin).toBeGreaterThanOrEqual(CAMERA_MARGIN_SHARE - 1e-6);
      }
    }
  });

  it('keeps a part at the edge of the object centred, not cropped at the plate', () => {
    const corner = box(0, 0, 40, 40);
    const frame = cameraFrame({ full, focus: [corner], aspect: 1.5 });
    expect(frame.x + frame.width / 2).toBeCloseTo(20, 5);
    expect(frame.y + frame.height / 2).toBeCloseTo(20, 5);
  });

  it('follows the aspect of the plate', () => {
    const frame = cameraFrame({ full, focus: [box(600, 300, 60, 80)], aspect: 2 });
    expect(frame.width / frame.height).toBeCloseTo(2, 5);
  });

  it('gives the whole frame when the part spans most of the object', () => {
    const frame = cameraFrame({ full, focus: [box(0, 0, 1400, 800)], aspect: 1.5 });
    expect(frame.width).toBeCloseTo(full.width, 5);
  });
});

describe('unionBoxes and boxOf', () => {
  it('joins boxes, and is null for none', () => {
    expect(unionBoxes([box(0, 0, 10, 10), box(20, 5, 10, 10)])).toEqual({
      left: 0,
      top: 0,
      right: 30,
      bottom: 15,
    });
    expect(unionBoxes([])).toBeNull();
  });

  it('converts a frame to edges', () => {
    expect(boxOf({ x: 1, y: 2, width: 3, height: 4 })).toEqual({
      left: 1,
      top: 2,
      right: 4,
      bottom: 6,
    });
  });
});

describe('focusBoxesFor', () => {
  // A front and a rear wheel, far apart on the object, each 300 units across.
  const rear = box(150, 420, 300, 300);
  const front = box(950, 420, 300, 300);

  it('frames the one group of a single-group part, unchanged', () => {
    expect(focusBoxesFor([rear])).toEqual([rear]);
    expect(focusBoxesFor([])).toEqual([]);
  });

  it('keeps a pair of groups that sit close together as one region', () => {
    const near = box(400, 420, 300, 300);
    expect(focusBoxesFor([rear, near])).toEqual([rear, near]);
  });

  it('frames the front group of two equal wheels far apart, not their union', () => {
    expect(focusBoxesFor([rear, front])).toEqual([front]);
  });

  it('frames the larger group when the two are unequal and far apart', () => {
    const small = box(150, 420, 120, 120);
    expect(focusBoxesFor([small, front])).toEqual([front]);
    const large = box(0, 0, 500, 500);
    expect(focusBoxesFor([large, front])).toEqual([large]);
  });

  it('moves the camera in for a spread-wide part, onto its chosen group', () => {
    const full = { x: 0, y: 0, width: 1400, height: 800 };
    const frame = cameraFrame({ full, focus: [rear, front], aspect: 1.5 });
    expect(frame.width).toBeLessThan(full.width);
    // The frame holds the front group, and leaves the rear group out: the move is onto one wheel.
    expect(frame.x).toBeLessThanOrEqual(front.left);
    expect(frame.x + frame.width).toBeGreaterThanOrEqual(front.right);
    expect(frame.x).toBeGreaterThan(rear.right);
  });
});

describe('tweenAt', () => {
  const from = { x: 0, y: 0, width: 100, height: 100 };
  const to = { x: 50, y: 50, width: 50, height: 50 };
  const linear = (t: number) => t;

  it('is the start before the move, the end after it, and between in the middle', () => {
    const tween = { from, to, start: 1000, duration: 700 };
    expect(tweenAt(tween, 900, linear)).toEqual(from);
    expect(tweenAt(tween, 1700, linear)).toEqual(to);
    expect(tweenAt(tween, 1350, linear).width).toBeCloseTo(75, 5);
  });

  it('jumps to the end at once for a zero duration (reduced motion)', () => {
    expect(tweenAt({ from, to, start: 0, duration: 0 }, 0, linear)).toEqual(to);
  });
});
