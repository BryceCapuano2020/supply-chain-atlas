import { describe, expect, it } from 'vitest';

import { must } from '../../test/helpers';

import { anchorAt, emphasisFor, labelSide, nudgeLabels, type LabelSlot } from './layout';

describe('emphasisFor', () => {
  const hero = ['frame', 'wheelset'];

  it('draws everything in full when assembled with nothing active', () => {
    expect(emphasisFor('frame', { heroNodeIds: hero, exploded: false, activeNodeId: null })).toBe(
      'full',
    );
    expect(emphasisFor('cockpit', { heroNodeIds: hero, exploded: false, activeNodeId: null })).toBe(
      'full',
    );
  });

  it('keeps hero parts full and steps non-hero parts back when exploded', () => {
    expect(emphasisFor('frame', { heroNodeIds: hero, exploded: true, activeNodeId: null })).toBe(
      'full',
    );
    expect(emphasisFor('cockpit', { heroNodeIds: hero, exploded: true, activeNodeId: null })).toBe(
      'quiet',
    );
  });

  it('marks the active node and fades every other node, heroes included', () => {
    const state = { heroNodeIds: hero, exploded: true, activeNodeId: 'frame' };
    expect(emphasisFor('frame', state)).toBe('active');
    expect(emphasisFor('wheelset', state)).toBe('faded');
    expect(emphasisFor('cockpit', state)).toBe('faded');
  });
});

describe('anchorAt', () => {
  it('returns the home point when no part has moved', () => {
    expect(anchorAt({ x: 40, y: 55 }, [], [800, 600])).toEqual({ x: 40, y: 55 });
  });

  it('converts a view box offset into percent of the view box', () => {
    const anchor = anchorAt({ x: 40, y: 55 }, [{ dx: -40, dy: 60 }], [800, 600]);
    expect(anchor.x).toBeCloseTo(35);
    expect(anchor.y).toBeCloseTo(65);
  });

  it('uses the mean offset for a node with several parts', () => {
    const anchor = anchorAt(
      { x: 50, y: 50 },
      [
        { dx: 0, dy: -60 },
        { dx: 0, dy: 60 },
      ],
      [800, 600],
    );
    expect(anchor).toEqual({ x: 50, y: 50 });
  });
});

describe('labelSide', () => {
  it('puts labels on the side of the figure their node is on', () => {
    expect(labelSide(20)).toBe('left');
    expect(labelSide(80)).toBe('right');
    expect(labelSide(50)).toBe('right');
  });
});

describe('nudgeLabels', () => {
  const bounds = { gap: 6, min: 4, max: 96 };

  function ysOf(slots: LabelSlot[], result: Map<string, number>): [string, number][] {
    return slots
      .filter((slot) => slot.side === 'left')
      .map((slot): [string, number] => [slot.id, result.get(slot.id) ?? Number.NaN])
      .sort((a, b) => a[1] - b[1]);
  }

  it('leaves well separated labels where they are', () => {
    const slots: LabelSlot[] = [
      { id: 'a', side: 'left', y: 20 },
      { id: 'b', side: 'left', y: 50 },
      { id: 'c', side: 'left', y: 80 },
    ];
    const result = nudgeLabels(slots, bounds);
    expect(result.get('a')).toBe(20);
    expect(result.get('b')).toBe(50);
    expect(result.get('c')).toBe(80);
  });

  it('pushes overlapping labels apart so that no two are closer than the gap', () => {
    const slots: LabelSlot[] = [
      { id: 'wheelset', side: 'left', y: 60 },
      { id: 'rear_derailleur', side: 'left', y: 61 },
      { id: 'tires', side: 'left', y: 62 },
    ];
    const ys = ysOf(slots, nudgeLabels(slots, bounds)).map(([, y]) => y);
    const [y0, y1, y2] = [must(ys[0], 'label 1'), must(ys[1], 'label 2'), must(ys[2], 'label 3')];
    expect(y1 - y0).toBeGreaterThanOrEqual(6 - 1e-9);
    expect(y2 - y1).toBeGreaterThanOrEqual(6 - 1e-9);
  });

  it('keeps the labels inside the bounds at the bottom edge', () => {
    const slots: LabelSlot[] = [
      { id: 'a', side: 'right', y: 94 },
      { id: 'b', side: 'right', y: 95 },
      { id: 'c', side: 'right', y: 99 },
    ];
    const result = nudgeLabels(slots, bounds);
    for (const slot of slots) {
      expect(must(result.get(slot.id), slot.id)).toBeLessThanOrEqual(96 + 1e-9);
    }
    expect(result.get('c')).toBe(96);
    expect(
      must(result.get('b'), 'label b') - must(result.get('a'), 'label a'),
    ).toBeGreaterThanOrEqual(6 - 1e-9);
  });

  it('keeps the labels inside the bounds at the top edge', () => {
    const slots: LabelSlot[] = [
      { id: 'a', side: 'left', y: -10 },
      { id: 'b', side: 'left', y: 0 },
    ];
    const result = nudgeLabels(slots, bounds);
    expect(result.get('a')).toBe(4);
    expect(result.get('b')).toBe(10);
  });

  it('resolves each side independently', () => {
    const slots: LabelSlot[] = [
      { id: 'a', side: 'left', y: 50 },
      { id: 'b', side: 'right', y: 50 },
    ];
    const result = nudgeLabels(slots, bounds);
    expect(result.get('a')).toBe(50);
    expect(result.get('b')).toBe(50);
  });

  it('does not depend on the order of the input', () => {
    const slots: LabelSlot[] = [
      { id: 'tires', side: 'left', y: 80 },
      { id: 'frame', side: 'left', y: 47 },
      { id: 'wheelset', side: 'left', y: 61 },
      { id: 'rear_derailleur', side: 'left', y: 61 },
    ];
    const forward = nudgeLabels(slots, bounds);
    const reversed = nudgeLabels([...slots].reverse(), bounds);
    expect([...reversed.entries()].sort()).toEqual([...forward.entries()].sort());
  });

  it('falls back to an even spread when the labels cannot fit at all', () => {
    const slots: LabelSlot[] = Array.from({ length: 5 }, (_, index) => ({
      id: `n${index}`,
      side: 'left' as const,
      y: 50,
    }));
    const ys = [...nudgeLabels(slots, { gap: 30, min: 4, max: 96 }).values()].sort((a, b) => a - b);
    expect(ys[0]).toBe(4);
    expect(ys[4]).toBe(4 + 4 * 30);
  });
});
