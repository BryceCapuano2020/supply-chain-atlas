import { expect } from 'vitest';

import { CHAIN_METRICS, monoWidth, nameWidth, type ChainLayout } from './layout';

interface Rect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The segments of a path made of M, H, V and L commands, as pairs of points, each with its command. */
export function segmentsOf(
  d: string,
): { from: [number, number]; to: [number, number]; axis: 'h' | 'v' | 'd' }[] {
  const tokens = d.match(/[MHVL]|-?\d+(\.\d+)?/g) ?? [];
  const out: { from: [number, number]; to: [number, number]; axis: 'h' | 'v' | 'd' }[] = [];
  let x = 0;
  let y = 0;
  let command = 'M';
  let index = 0;
  const number = () => Number(tokens[index++]);
  while (index < tokens.length) {
    const token = tokens[index];
    if (token === 'M' || token === 'H' || token === 'V' || token === 'L') {
      command = token;
      index += 1;
      continue;
    }
    if (command === 'H') {
      const nx = number();
      out.push({ from: [x, y], to: [nx, y], axis: 'h' });
      x = nx;
    } else if (command === 'V') {
      const ny = number();
      out.push({ from: [x, y], to: [x, ny], axis: 'v' });
      y = ny;
    } else {
      const nx = number();
      const ny = number();
      if (command === 'M') {
        x = nx;
        y = ny;
        command = 'L';
      } else {
        out.push({ from: [x, y], to: [nx, ny], axis: nx === x ? 'v' : ny === y ? 'h' : 'd' });
        x = nx;
        y = ny;
      }
    }
  }
  return out;
}

/** Whether a segment passes through the interior of a rectangle (its edges do not count). */
function crosses(segment: { from: [number, number]; to: [number, number] }, rect: Rect): boolean {
  const inset = 0.75;
  const left = rect.x + inset;
  const right = rect.x + rect.width - inset;
  const top = rect.y + inset;
  const bottom = rect.y + rect.height - inset;
  const [x1, y1] = segment.from;
  const [x2, y2] = segment.to;
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);
  return maxX > left && minX < right && maxY > top && minY < bottom;
}

/**
 * The invariants of every chain layout: boxes and chips never overlap; every trunk and drop is
 * orthogonal; a drop runs from its trunk's bus to its child's top centre, and a trunk leaves its
 * parent's bottom centre; no connector passes through a box or a chip; and every text fits its box at
 * the estimated widths.
 */
export function expectChainInvariants(layout: ChainLayout): void {
  const m = CHAIN_METRICS;
  const boxRects: Rect[] = layout.boxes.map((box) => ({
    id: box.id,
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
  }));
  const chipRects: Rect[] = layout.chips.map((chip) => ({
    id: chip.id,
    x: chip.x,
    y: chip.y,
    width: chip.width,
    height: chip.height,
  }));
  const all = [...boxRects, ...chipRects];
  all.forEach((a, i) => {
    all.slice(i + 1).forEach((b) => {
      const apart =
        a.x + a.width <= b.x + 0.01 ||
        b.x + b.width <= a.x + 0.01 ||
        a.y + a.height <= b.y + 0.01 ||
        b.y + b.height <= a.y + 0.01;
      expect(apart, `${a.id} and ${b.id} overlap`).toBe(true);
    });
  });

  for (const box of layout.boxes) {
    expect(box.x, `${box.id} clears the gutter`).toBeGreaterThanOrEqual(m.gutter);
    expect(box.x + box.width, `${box.id} is inside the plate`).toBeLessThanOrEqual(
      layout.width + 0.01,
    );
    expect(box.y + box.height, `${box.id} is inside the plate height`).toBeLessThanOrEqual(
      layout.height + 0.01,
    );
    const inner = box.width - m.boxPadX * 2;
    const longest = Math.max(0, ...box.nameLines.map((line) => nameWidth(line)));
    expect(longest, `${box.id} names fit its box`).toBeLessThanOrEqual(inner + 0.01);
    for (const note of box.notes) {
      expect(monoWidth(note), `${box.id} note fits its box`).toBeLessThanOrEqual(inner + 0.01);
    }
    expect(box.height, `${box.id} is tall enough for its lines`).toBeGreaterThanOrEqual(
      m.boxTop + m.tierLine + m.nameGap + box.nameLines.length * m.nameLine + m.boxPadBottom - 0.01,
    );
  }
  for (const chip of layout.chips) {
    // Each line of a chip's text fits its width. A long step wraps onto more lines; it is never cut.
    for (const line of chip.lines) {
      expect(monoWidth(line), `${chip.id} line fits its chip`).toBeLessThanOrEqual(
        chip.width - m.chipPadX * 2 - 2 + 0.01,
      );
    }
    expect(chip.lines.join(' ')).not.toContain('…');
  }

  const byId = new Map(layout.boxes.map((box) => [box.id, box]));
  const connectors = [
    ...layout.trunks.map((trunk) => ({ id: trunk.id, d: trunk.d, kind: 'trunk' as const })),
    ...layout.drops.map((drop) => ({ id: drop.id, d: drop.d, kind: 'drop' as const })),
  ];
  for (const connector of connectors) {
    const segments = segmentsOf(connector.d);
    for (const segment of segments) {
      expect(segment.axis, `${connector.id} is orthogonal`).not.toBe('d');
    }
    for (const box of boxRects) {
      for (const segment of segments) {
        expect(crosses(segment, box), `${connector.id} crosses ${box.id}`).toBe(false);
      }
    }
    for (const chip of chipRects) {
      for (const segment of segments) {
        expect(crosses(segment, chip), `${connector.id} crosses ${chip.id}`).toBe(false);
      }
    }
  }

  for (const trunk of layout.trunks) {
    const parent = byId.get(trunk.parentId);
    expect(parent, `${trunk.id} has a parent`).toBeDefined();
    if (parent === undefined) {
      continue;
    }
    const first = segmentsOf(trunk.d)[0];
    expect(first?.from[0]).toBeCloseTo(parent.x + parent.width / 2, 0);
    expect(first?.from[1]).toBeCloseTo(parent.y + parent.height, 0);
  }
  for (const drop of layout.drops) {
    const child = byId.get(drop.childId);
    expect(child, `${drop.id} has a child`).toBeDefined();
    if (child === undefined) {
      continue;
    }
    const segments = segmentsOf(drop.d);
    const last = segments[segments.length - 1];
    expect(last?.to[0]).toBeCloseTo(child.x + child.width / 2, 0);
    expect(last?.to[1]).toBeCloseTo(child.y, 0);
    const parent = byId.get(drop.parentId);
    expect(parent, `${drop.id} has a parent`).toBeDefined();
    if (parent !== undefined) {
      expect(last?.from[1], `${drop.id} hangs from a bus under its parent`).toBeGreaterThan(
        parent.y + parent.height,
      );
      expect(last?.from[1]).toBeLessThan(child.y);
    }
  }

  // Rows sit one under the other: each row's boxes start below every box of the row above.
  const depths = [...new Set(layout.boxes.map((box) => box.depth))].sort((a, b) => a - b);
  let previousBottom = -Infinity;
  for (const depth of depths) {
    const row = layout.boxes.filter((box) => box.depth === depth);
    const top = Math.min(...row.map((box) => box.y));
    expect(top, `row ${depth} sits below the row above`).toBeGreaterThan(previousBottom);
    previousBottom = Math.max(...row.map((box) => box.y + box.height));
  }
}
