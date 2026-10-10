import { describe, expect, it } from 'vitest';

import { HIT_TOLERANCE_PX, hitTest, type HitCandidate } from './hit';

const CANDIDATES: HitCandidate[] = [
  { id: 'far', x: 100, y: 100, visible: true },
  { id: 'near', x: 104, y: 100, visible: true },
  { id: 'hidden', x: 101, y: 100, visible: false },
];

describe('hitTest', () => {
  it('returns the nearest visible place within the tolerance', () => {
    expect(hitTest(CANDIDATES, 103, 100)).toBe('near');
    expect(hitTest(CANDIDATES, 97, 100)).toBe('far');
  });

  it('returns null beyond the tolerance', () => {
    // Both places sit 13 px or more from (100, 113), so nothing is in reach there.
    expect(hitTest(CANDIDATES, 100, 100 + HIT_TOLERANCE_PX + 1)).toBeNull();
    expect(hitTest(CANDIDATES, 100, 100 + HIT_TOLERANCE_PX - 1)).toBe('far');
  });

  it('never returns a place on the far side or off the plate', () => {
    expect(hitTest([{ id: 'x', x: 10, y: 10, visible: false }], 10, 10)).toBeNull();
  });

  it('breaks an exact tie by id, whatever order the places come in', () => {
    const pair: HitCandidate[] = [
      { id: 'b', x: 50, y: 50, visible: true },
      { id: 'a', x: 50, y: 50, visible: true },
    ];
    expect(hitTest(pair, 50, 50)).toBe('a');
    expect(hitTest([...pair].reverse(), 50, 50)).toBe('a');
  });

  it('uses the given tolerance', () => {
    expect(hitTest(CANDIDATES, 130, 100, 40)).toBe('near');
  });
});
