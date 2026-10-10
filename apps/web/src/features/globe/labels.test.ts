import { describe, expect, it } from 'vitest';
import { labelPriority, layoutLabels, type LabelCandidate } from './labels';

const frame = { width: 600, height: 600 };
const wide = { width: 80, height: 16 };

function candidate(id: string, x: number, y: number, priority = 0, box = wide): LabelCandidate {
  return { id, x, y, priority, ...box };
}

describe('layoutLabels', () => {
  it('places a lone label beside its dot, to the right first', () => {
    const placed = layoutLabels([candidate('a', 300, 300)], frame, null);
    expect(placed.get('a')).toEqual({ left: 307, top: 292 });
  });

  it('never overlaps: the lower-priority label is moved or hidden', () => {
    const placed = layoutLabels(
      [candidate('low', 300, 300, 5), candidate('high', 300, 300, 1)],
      frame,
      null,
    );
    const high = placed.get('high');
    expect(high).toBeDefined();
    // The lower-priority label is either elsewhere, clear of the first, or hidden.
    const low = placed.get('low');
    if (low !== undefined) {
      const separated =
        low.left >= (high?.left ?? 0) + wide.width + 3 ||
        low.left + wide.width + 3 <= (high?.left ?? 0) ||
        low.top >= (high?.top ?? 0) + wide.height + 3 ||
        low.top + wide.height + 3 <= (high?.top ?? 0);
      expect(separated).toBe(true);
    }
  });

  it('hides a label that has no clear position', () => {
    const crowd = [
      candidate('a', 300, 300, 0),
      candidate('b', 300, 300, 1),
      candidate('c', 300, 300, 2),
      candidate('d', 300, 300, 3),
      candidate('e', 300, 300, 4),
    ];
    const placed = layoutLabels(crowd, frame, null);
    expect(placed.has('a')).toBe(true);
    expect(placed.size).toBeLessThan(crowd.length);
  });

  it('keeps labels inside the limb circle and hides those that would cross it', () => {
    const limb = { cx: 300, cy: 300, r: 100 };
    const placed = layoutLabels(
      [candidate('inside', 300, 300), candidate('edge', 395, 300, 1)],
      frame,
      limb,
    );
    expect(placed.has('inside')).toBe(true);
    expect(placed.has('edge')).toBe(false);
  });

  it('keeps labels inside the frame', () => {
    const placed = layoutLabels([candidate('corner', 595, 595)], frame, null);
    const at = placed.get('corner');
    if (at !== undefined) {
      expect(at.left + wide.width).toBeLessThanOrEqual(frame.width);
      expect(at.top + wide.height).toBeLessThanOrEqual(frame.height);
    }
  });

  it('is deterministic whatever the input order', () => {
    const items = [
      candidate('x', 100, 100, 2),
      candidate('y', 104, 102, 1),
      candidate('z', 300, 200, 3),
    ];
    const forward = layoutLabels(items, frame, null);
    const backward = layoutLabels([...items].reverse(), frame, null);
    expect([...forward.entries()]).toEqual([...backward.entries()]);
  });
});

describe('labelPriority', () => {
  it('ranks active places first, then cited, then precision', () => {
    const active = labelPriority({ active: true, cited: false, precisionRank: 3 });
    const citedInactive = labelPriority({ active: false, cited: true, precisionRank: 0 });
    const probableInactive = labelPriority({ active: false, cited: false, precisionRank: 0 });
    const preciseProbable = labelPriority({ active: false, cited: false, precisionRank: 1 });
    expect(active).toBeLessThan(citedInactive);
    expect(citedInactive).toBeLessThan(probableInactive);
    expect(probableInactive).toBeLessThan(preciseProbable);
  });
});
