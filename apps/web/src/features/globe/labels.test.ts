import { describe, expect, it } from 'vitest';

import {
  DOT_GAP_PX,
  LABEL_REACH_PX,
  LEADER_AFTER_PX,
  labelPriority,
  layoutLabels,
  spotsAround,
  type LabelCandidate,
  type LabelCircle,
} from './labels';

const frame = { width: 600, height: 600 };
const wide = { width: 80, height: 16 };

function candidate(id: string, x: number, y: number, priority = 0, box = wide): LabelCandidate {
  return { id, x, y, priority, ...box };
}

/** The distance from a dot to the nearest point of a label's box. */
function reachOf(dot: { x: number; y: number }, left: number, top: number, box = wide): number {
  const nx = Math.min(left + box.width, Math.max(left, dot.x));
  const ny = Math.min(top + box.height, Math.max(top, dot.y));
  return Math.hypot(nx - dot.x, ny - dot.y);
}

describe('spotsAround', () => {
  it('puts the first spots beside the dot, to the right first, then left, above and below', () => {
    const [right, left, above, below] = spotsAround(300, 300, wide);
    expect(right).toMatchObject({ left: 300 + DOT_GAP_PX, top: 292 });
    expect(left).toMatchObject({ left: 300 - DOT_GAP_PX - wide.width, top: 292 });
    expect(above).toMatchObject({ left: 260, top: 300 - DOT_GAP_PX - wide.height });
    expect(below).toMatchObject({ left: 260, top: 300 + DOT_GAP_PX });
  });

  it('keeps every spot within the reach of its dot', () => {
    for (const spot of spotsAround(300, 300, wide)) {
      expect(reachOf({ x: 300, y: 300 }, spot.left, spot.top)).toBeLessThanOrEqual(
        LABEL_REACH_PX + 1e-6,
      );
    }
  });

  it('keeps the far spots no further than the reach, for a label of any shape', () => {
    const tall = { width: 60, height: 28 };
    for (const spot of spotsAround(200, 200, tall)) {
      expect(reachOf({ x: 200, y: 200 }, spot.left, spot.top, tall)).toBeLessThanOrEqual(
        LABEL_REACH_PX + 1e-6,
      );
    }
  });
});

describe('layoutLabels', () => {
  it('moves a bottom-edge label clear of the floating site-list control', () => {
    const placed = layoutLabels([candidate('site', 300, 560)], frame, null, [], 0, [
      { left: 0, top: 536, right: 600, bottom: 600 },
    ]);
    const label = placed.get('site');
    expect(label).toBeDefined();
    expect((label?.top ?? 600) + wide.height).toBeLessThan(536);
  });

  it('places a lone label beside its dot, to the right first, with no leader', () => {
    const placed = layoutLabels([candidate('a', 300, 300)], frame, null);
    expect(placed.get('a')).toEqual({ left: 307, top: 292, leader: null });
  });

  it('never overlaps: the lower-priority label is moved or hidden', () => {
    const placed = layoutLabels(
      [candidate('low', 300, 300, 5), candidate('high', 300, 300, 1)],
      frame,
      null,
    );
    const high = placed.get('high');
    expect(high).toBeDefined();
    const low = placed.get('low');
    expect(low).toBeDefined();
    const separated =
      (low?.left ?? 0) >= (high?.left ?? 0) + wide.width + 3 ||
      (low?.left ?? 0) + wide.width + 3 <= (high?.left ?? 0) ||
      (low?.top ?? 0) >= (high?.top ?? 0) + wide.height + 3 ||
      (low?.top ?? 0) + wide.height + 3 <= (high?.top ?? 0);
    expect(separated).toBe(true);
  });

  it('moves a crowded label away from its dot and gives it a leader to the dot', () => {
    // Eight labels fit beside one dot. The ninth must move out, and so gets a leader.
    const crowd = Array.from({ length: 9 }, (_, index) => candidate(`p${index}`, 300, 300, index));
    const placed = layoutLabels(crowd, frame, null);
    const moved = placed.get('p8');
    expect(moved).toBeDefined();
    expect(moved?.leader).not.toBeNull();
    // The leader joins the label's own edge, nearest the dot, within the reach.
    const leader = moved?.leader ?? { x: 0, y: 0 };
    expect(Math.hypot(leader.x - 300, leader.y - 300)).toBeLessThanOrEqual(LABEL_REACH_PX + 1e-6);
    expect(placed.get('p0')?.leader).toBeNull();
  });

  it('drops a label only when no spot within reach of its dot is free', () => {
    const crowd = Array.from({ length: 60 }, (_, index) =>
      candidate(`p${String(index).padStart(2, '0')}`, 300, 300, index),
    );
    const placed = layoutLabels(crowd, frame, null);
    expect(placed.size).toBeGreaterThan(0);
    expect(placed.size).toBeLessThan(crowd.length);
    for (const spot of placed.values()) {
      expect(reachOf({ x: 300, y: 300 }, spot.left, spot.top)).toBeLessThanOrEqual(
        LABEL_REACH_PX + 1e-6,
      );
    }
  });

  it('keeps labels inside the limb circle, moving a label that would cross it', () => {
    const limb = { cx: 300, cy: 300, r: 100 };
    const placed = layoutLabels(
      [candidate('inside', 300, 300), candidate('edge', 395, 300, 1)],
      frame,
      limb,
    );
    expect(placed.has('inside')).toBe(true);
    const edge = placed.get('edge');
    expect(edge).toBeDefined();
    const corners = [
      [edge?.left ?? 0, edge?.top ?? 0],
      [(edge?.left ?? 0) + wide.width, edge?.top ?? 0],
      [edge?.left ?? 0, (edge?.top ?? 0) + wide.height],
      [(edge?.left ?? 0) + wide.width, (edge?.top ?? 0) + wide.height],
    ];
    for (const [x = 0, y = 0] of corners) {
      expect(Math.hypot(x - 300, y - 300)).toBeLessThanOrEqual(100);
    }
  });

  it('keeps labels inside the frame', () => {
    const placed = layoutLabels([candidate('corner', 595, 595)], frame, null);
    const at = placed.get('corner');
    expect(at).toBeDefined();
    expect((at?.left ?? 0) + wide.width).toBeLessThanOrEqual(frame.width);
    expect((at?.top ?? 0) + wide.height).toBeLessThanOrEqual(frame.height);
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

/** The nearest distance from a circle's centre to a label's box, 0 when the centre is inside it. */
function clearanceOf(circle: LabelCircle, left: number, top: number, box: typeof wide): number {
  const nearX = Math.min(left + box.width, Math.max(left, circle.cx));
  const nearY = Math.min(top + box.height, Math.max(top, circle.cy));
  return Math.hypot(nearX - circle.cx, nearY - circle.cy) - circle.r;
}

describe('layoutLabels: marks are obstacles', () => {
  // Seven sites in one cluster, as the Japan, China and Southeast Asia sites sit on the globe, each
  // with its own ring (r 6) and a dot beside it. Labels are wider than the gaps between the marks.
  const cluster = [
    { id: 'tianjin', x: 300, y: 250 },
    { id: 'shimonoseki', x: 330, y: 262 },
    { id: 'sakai', x: 352, y: 252 },
    { id: 'kunshan', x: 318, y: 290 },
    { id: 'batangas', x: 300, y: 330 },
    { id: 'johor', x: 262, y: 300 },
    { id: 'singapore', x: 338, y: 318 },
  ];
  const seven = cluster.map((site, index) =>
    candidate(site.id, site.x, site.y, index, { width: 96, height: 26 }),
  );
  const rings = cluster.map((site) => ({ cx: site.x, cy: site.y, r: 6 }));

  it('never lets a label cover a mark, and never lets two labels overlap', () => {
    const placed = layoutLabels(seven, frame, null, rings);
    expect(placed.size).toBeGreaterThanOrEqual(5);
    for (const [id, spot] of placed) {
      const box = { width: 96, height: 26 };
      for (const ring of rings) {
        expect(
          clearanceOf(ring, spot.left, spot.top, box),
          `${id} clear of a mark`,
        ).toBeGreaterThanOrEqual(0);
      }
    }
    const ids = [...placed.keys()];
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const a = placed.get(ids[i] ?? '');
        const b = placed.get(ids[j] ?? '');
        const apart =
          (a?.left ?? 0) + 96 <= (b?.left ?? 0) ||
          (b?.left ?? 0) + 96 <= (a?.left ?? 0) ||
          (a?.top ?? 0) + 26 <= (b?.top ?? 0) ||
          (b?.top ?? 0) + 26 <= (a?.top ?? 0);
        expect(apart, `${ids[i]} and ${ids[j]} apart`).toBe(true);
      }
    }
  });

  it('keeps a label clear of its own ring as well, so no label sits on the mark it names', () => {
    const lone = candidate('shimonoseki', 300, 300, 0, { width: 96, height: 26 });
    const placed = layoutLabels([lone], frame, null, [{ cx: 300, cy: 300, r: 6 }]);
    const spot = placed.get('shimonoseki');
    expect(spot).toBeDefined();
    expect(
      clearanceOf({ cx: 300, cy: 300, r: 6 }, spot?.left ?? 0, spot?.top ?? 0, {
        width: 96,
        height: 26,
      }),
    ).toBeGreaterThanOrEqual(0);
  });

  it('draws a leader only when a label is displaced more than LEADER_AFTER_PX from its dot', () => {
    expect(LEADER_AFTER_PX).toBe(18);
    const placed = layoutLabels([candidate('a', 300, 300)], frame, null);
    expect(placed.get('a')?.leader).toBeNull();
    // Marks round the dot block its nearer spots, so the label moves out and gets a leader.
    const around = Array.from({ length: 8 }, (_, index) => {
      const angle = (index * Math.PI) / 4;
      return { cx: 300 + Math.cos(angle) * 12, cy: 300 + Math.sin(angle) * 12, r: 5 };
    });
    const moved = layoutLabels(
      [candidate('a', 300, 300, 0, { width: 40, height: 16 })],
      frame,
      null,
      around,
    ).get('a');
    expect(moved).toBeDefined();
    expect(moved?.leader).not.toBeNull();
    expect(
      Math.hypot((moved?.leader?.x ?? 0) - 300, (moved?.leader?.y ?? 0) - 300),
    ).toBeGreaterThan(LEADER_AFTER_PX);
  });
});
