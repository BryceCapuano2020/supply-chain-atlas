import { describe, expect, it } from 'vitest';

import {
  EXPLODE_DURATION_MS,
  clockProgress,
  easeInOutCubic,
  partOffset,
  partTransform,
  staggerOffsets,
  stepClock,
} from './motion';

import type { IllustrationPart } from '../../contract/types';

function part(nodeId: string, groupId: string, dx: number, dy: number): IllustrationPart {
  return { node_id: nodeId, group_id: groupId, explode: { dx, dy } };
}

describe('partTransform', () => {
  const frame = part('frame', 'frame', -40, -20);

  it('is the identity translate when assembled', () => {
    expect(partTransform(frame, 0)).toBe('translate(0 0)');
  });

  // The explode travel is drawn at EXPLODE_TRAVEL (0.72) of the recorded offset: -40 and -20 become -28.8 and -14.4.
  it('reaches the full explode travel at progress 1', () => {
    expect(partTransform(frame, 1)).toBe('translate(-28.8 -14.4)');
  });

  it('clamps progress outside 0 to 1', () => {
    expect(partTransform(frame, -3)).toBe('translate(0 0)');
    expect(partTransform(frame, 7)).toBe('translate(-28.8 -14.4)');
  });

  it('applies easing, so the midpoint is exactly half the travel and early steps are small', () => {
    expect(partTransform(frame, 0.5)).toBe('translate(-14.4 -7.2)');
    expect(partTransform(frame, 0.2)).toBe('translate(-0.92 -0.46)');
  });

  it('never returns negative zero', () => {
    expect(partTransform(part('x', 'x', 0, -10), 0)).toBe('translate(0 0)');
  });
});

describe('partOffset', () => {
  it('moves monotonically from 0 to the explode vector', () => {
    const wheel = part('wheelset', 'wheelset', 60, 30);
    let previous = 0;
    for (let step = 0; step <= 10; step += 1) {
      const { dx } = partOffset(wheel, step / 10);
      expect(dx).toBeGreaterThanOrEqual(previous);
      previous = dx;
    }
    expect(previous).toBeCloseTo(43.2, 9);
  });
});

describe('easeInOutCubic', () => {
  it('fixes both ends and the midpoint', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(1)).toBe(1);
  });
});

describe('clockProgress', () => {
  it('is 0 before a part starts and 1 once it has arrived', () => {
    expect(clockProgress(0.1, 0.4)).toBe(0);
    expect(clockProgress(1, 0)).toBe(1);
  });

  it('gives parts with later offsets less progress at the same clock value', () => {
    expect(clockProgress(0.6, 0)).toBeGreaterThan(clockProgress(0.6, 0.3));
  });
});

describe('staggerOffsets', () => {
  const parts = [
    part('cockpit', 'cockpit', 80, -50),
    part('frame', 'frame', -40, -20),
    part('tires', 'tires', -40, 50),
    part('wheelset', 'wheelset', -40, 30),
    part('saddle', 'saddle', 0, 0),
  ];

  it('starts heroes first, then the parts that travel furthest', () => {
    const offsets = staggerOffsets(parts, ['frame', 'wheelset', 'tires']);
    const order = [...offsets.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id);
    expect(order).toEqual(['tires', 'wheelset', 'frame', 'cockpit', 'saddle']);
  });

  it('spans the stagger window from 0 to the last offset', () => {
    const offsets = staggerOffsets(parts, []);
    expect(Math.min(...offsets.values())).toBe(0);
    expect(Math.max(...offsets.values())).toBeCloseTo(0.45);
  });

  it('does not depend on input order', () => {
    const forward = staggerOffsets(parts, ['frame']);
    const reversed = staggerOffsets([...parts].reverse(), ['frame']);
    expect(reversed).toEqual(forward);
  });

  it('gives a single part no delay', () => {
    expect(staggerOffsets([part('frame', 'frame', 1, 1)], []).get('frame')).toBe(0);
  });
});

describe('stepClock', () => {
  it('moves toward the target by the elapsed share of the duration', () => {
    expect(stepClock(0, 1, EXPLODE_DURATION_MS / 2)).toBeCloseTo(0.5);
    expect(stepClock(1, 0, EXPLODE_DURATION_MS / 4)).toBeCloseTo(0.75);
  });

  it('never overshoots the target', () => {
    expect(stepClock(0.9, 1, 10_000)).toBe(1);
    expect(stepClock(0.1, 0, 10_000)).toBe(0);
  });
});
