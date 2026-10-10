import { describe, expect, it } from 'vitest';
import {
  chooseConnectors,
  connectorPath,
  MAX_CONNECTORS,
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
