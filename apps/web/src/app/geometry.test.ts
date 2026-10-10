import { describe, expect, it } from 'vitest';

import {
  chooseConnectors,
  connectorPath,
  leaderEnd,
  leaderStart,
  MAX_CONNECTORS,
  ringRadius,
  type ConnectorCandidate,
} from './geometry';

function candidate(id: string, patch: Partial<ConnectorCandidate> = {}): ConnectorCandidate {
  return { id, x: 0, y: 0, visible: true, facing: 0.5, ...patch };
}

describe('connectorPath', () => {
  it('starts at the part and ends at the place with a curved quadratic segment', () => {
    const path = connectorPath({ x: 0, y: 0 }, { x: 100, y: 0 });
    expect(path).toMatch(/^M0 0 Q[-\d.]+ [-\d.]+ 100 0$/);
    // A horizontal line bows vertically, by 14% of its length.
    expect(path).toContain('Q50 14');
  });

  it('caps the bow so long leaders do not balloon', () => {
    const path = connectorPath({ x: 0, y: 0 }, { x: 1000, y: 0 });
    expect(path).toContain('Q500 60');
  });

  it('bows to the other side when the direction reverses', () => {
    const forward = connectorPath({ x: 0, y: 0 }, { x: 100, y: 0 });
    const backward = connectorPath({ x: 100, y: 0 }, { x: 0, y: 0 });
    expect(forward).toContain('Q50 14');
    expect(backward).toContain('Q50 -14');
  });

  it('returns a bare move for a zero-length connector', () => {
    expect(connectorPath({ x: 3, y: 4 }, { x: 3, y: 4 })).toBe('M3 4');
  });
});

describe('chooseConnectors', () => {
  it('keeps only places on the near side', () => {
    const picked = chooseConnectors([
      candidate('near', { facing: 0.9 }),
      candidate('far', { visible: false, facing: 0.95 }),
      candidate('behind', { facing: -0.2 }),
    ]);
    expect(picked.map((item) => item.id)).toEqual(['near']);
  });

  it('connects the nearest-to-camera places when there are more than eight', () => {
    const many = Array.from({ length: 12 }, (_, index) =>
      candidate(`p${String(index).padStart(2, '0')}`, { facing: index / 12 }),
    );
    const picked = chooseConnectors(many);
    expect(picked).toHaveLength(MAX_CONNECTORS);
    expect(picked[0]?.id).toBe('p11');
    expect(picked.map((item) => item.id)).not.toContain('p00');
  });

  it('breaks ties by id so the choice is stable', () => {
    const picked = chooseConnectors([
      candidate('b', { facing: 0.5 }),
      candidate('a', { facing: 0.5 }),
    ]);
    expect(picked.map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('keeps the other fields of each candidate', () => {
    const [picked] = chooseConnectors([candidate('only', { x: 12, y: 34 })]);
    expect(picked).toMatchObject({ id: 'only', x: 12, y: 34 });
  });
});

describe('leaderStart', () => {
  const box = { left: 100, top: 100, width: 80, height: 40 };
  const centre = { x: 140, y: 120 };

  it('leaves from the centre when the place is inside the part', () => {
    expect(leaderStart(box, centre, { x: 150, y: 125 })).toEqual(centre);
  });

  it('leaves from the edge of the part, in the direction of the place, not from the centre', () => {
    const start = leaderStart(box, centre, { x: 400, y: 120 });
    expect(start.y).toBeCloseTo(120, 6);
    expect(start.x).toBeGreaterThan(170);
    expect(start.x).toBeLessThanOrEqual(180);
  });

  it('leaves from the box edge even when the centre is off the middle of the box', () => {
    // A wide box, as a wheelset's outline is, with the origin near its left end.
    const wide = { left: 0, top: 0, width: 1000, height: 100 };
    const start = leaderStart(wide, { x: 50, y: 50 }, { x: 1200, y: 50 });
    expect(start.x).toBeGreaterThan(900);
    expect(start.x).toBeLessThanOrEqual(1000);
  });

  it('spreads leaders over the outline: two places in different directions leave from different points', () => {
    const right = leaderStart(box, centre, { x: 400, y: 120 });
    const below = leaderStart(box, centre, { x: 140, y: 400 });
    expect(Math.hypot(right.x - below.x, right.y - below.y)).toBeGreaterThan(20);
  });
});

describe('leaderEnd', () => {
  it('ends on the edge of the ring around the place, not at its centre', () => {
    const end = leaderEnd({ x: 100, y: 0 }, { x: 0, y: 0 }, ringRadius('site'));
    expect(end.x).toBeCloseTo(100 - ringRadius('site'), 6);
    expect(end.y).toBeCloseTo(0, 6);
  });

  it('keeps a place nearer than its ring as the end', () => {
    expect(leaderEnd({ x: 3, y: 0 }, { x: 0, y: 0 }, 6)).toEqual({ x: 3, y: 0 });
  });
});

describe('ringRadius', () => {
  it('matches each mark on the globe: a site ring is wider than a dot', () => {
    expect(ringRadius('site')).toBeGreaterThan(ringRadius('cited'));
    expect(ringRadius('cited')).toBe(ringRadius('probable'));
  });
});
