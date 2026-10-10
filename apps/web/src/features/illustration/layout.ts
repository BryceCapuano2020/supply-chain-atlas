export interface Point {
  x: number;
  y: number;
}

export type Emphasis = 'active' | 'full' | 'quiet' | 'faded';
export type LabelSide = 'left' | 'right';

export interface EmphasisState {
  heroNodeIds: readonly string[];
  exploded: boolean;
  activeNodeId: string | null;
}

/**
 * How strongly a node's parts are drawn. An active node stands out and everything else
 * recedes. Otherwise, when exploded, non-hero parts step back so the hero parts read first.
 */
export function emphasisFor(nodeId: string, state: EmphasisState): Emphasis {
  if (state.activeNodeId !== null) {
    return nodeId === state.activeNodeId ? 'active' : 'faded';
  }
  if (state.exploded && !state.heroNodeIds.includes(nodeId)) {
    return 'quiet';
  }
  return 'full';
}

/** Current anchor of a node in percent of the view box: its home point plus the mean part offset. */
export function anchorAt(
  home: Point,
  offsets: readonly { dx: number; dy: number }[],
  viewBox: readonly [number, number],
): Point {
  if (offsets.length === 0) {
    return home;
  }
  const [width, height] = viewBox;
  const total = offsets.reduce(
    (sum, offset) => ({ dx: sum.dx + offset.dx, dy: sum.dy + offset.dy }),
    {
      dx: 0,
      dy: 0,
    },
  );
  return {
    x: home.x + (total.dx / offsets.length / width) * 100,
    y: home.y + (total.dy / offsets.length / height) * 100,
  };
}

/** Labels sit on the side of the figure their node's home point is on. Stable while exploding. */
export function labelSide(homeX: number): LabelSide {
  return homeX < 50 ? 'left' : 'right';
}

export interface LabelSlot {
  id: string;
  side: LabelSide;
  /** Preferred vertical position, in the same units as `gap`, `min` and `max`. */
  y: number;
}

export interface LabelBounds {
  gap: number;
  min: number;
  max: number;
}

/**
 * Vertical collision pass for labels. Labels on each side keep at least `gap` between their
 * centres and stay inside [min, max]. The pass pushes labels down, then back up from the
 * bottom if needed, and only spreads them evenly as a last resort when they cannot fit.
 * The result depends only on the slots, not on their input order.
 */
export function nudgeLabels(slots: readonly LabelSlot[], bounds: LabelBounds): Map<string, number> {
  const placed = new Map<string, number>();
  for (const side of ['left', 'right'] as const) {
    const sorted = slots
      .filter((slot) => slot.side === side)
      .sort((a, b) => a.y - b.y || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const ys = spreadLabels(
      sorted.map((slot) => slot.y),
      bounds,
    );
    sorted.forEach((slot, index) => placed.set(slot.id, ys[index] ?? slot.y));
  }
  return placed;
}

function spreadLabels(ys: readonly number[], { gap, min, max }: LabelBounds): number[] {
  const out: number[] = [];
  let previous = min - gap;
  for (const y of ys) {
    previous = Math.max(y, previous + gap);
    out.push(previous);
  }
  let ceiling = max;
  for (let index = out.length - 1; index >= 0; index -= 1) {
    const value = Math.min(out[index] ?? min, ceiling);
    out[index] = value;
    ceiling = value - gap;
  }
  if ((out[0] ?? min) >= min) {
    return out;
  }
  return out.map((_, index) => min + index * gap);
}
