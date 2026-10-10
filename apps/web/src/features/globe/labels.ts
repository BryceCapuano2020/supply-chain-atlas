export interface LabelCandidate {
  id: string;
  /** Anchor of the place, in px relative to the globe container. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Lower sorts first and wins a collision. Ties fall back to id. */
  priority: number;
}

export interface LabelCircle {
  cx: number;
  cy: number;
  r: number;
}

export interface LabelBox {
  width: number;
  height: number;
}

export interface PlacedLabel {
  left: number;
  top: number;
}

/** Space a label keeps from its own dot, in px. */
const DOT_GAP_PX = 7;
/** Space kept between two labels, in px. */
const LABEL_PADDING_PX = 3;
/** Space kept between a label and the frame edge or the limb, in px. */
const EDGE_MARGIN_PX = 3;

type Rect = { left: number; top: number; right: number; bottom: number };

function rectFor(left: number, top: number, box: LabelBox): Rect {
  return { left, top, right: left + box.width, bottom: top + box.height };
}

function overlaps(a: Rect, b: Rect, padding: number): boolean {
  return (
    a.left < b.right + padding &&
    a.right + padding > b.left &&
    a.top < b.bottom + padding &&
    a.bottom + padding > b.top
  );
}

/** A rectangle lies inside the limb disc when all four corners do. */
function insideCircle(rect: Rect, circle: LabelCircle, margin: number): boolean {
  const radius = circle.r - margin;
  return [
    [rect.left, rect.top],
    [rect.right, rect.top],
    [rect.left, rect.bottom],
    [rect.right, rect.bottom],
  ].every(([x = 0, y = 0]) => Math.hypot(x - circle.cx, y - circle.cy) <= radius);
}

/** Right, left, above, then below the dot. The first position that is clear wins. */
function positionsFor(x: number, y: number, box: LabelBox): [number, number][] {
  return [
    [x + DOT_GAP_PX, y - box.height / 2],
    [x - DOT_GAP_PX - box.width, y - box.height / 2],
    [x - box.width / 2, y - DOT_GAP_PX - box.height],
    [x - box.width / 2, y + DOT_GAP_PX],
  ];
}

/**
 * Places labels next to their dots without overlap. Candidates are taken in priority order, so
 * a label that would overlap one already placed is tried elsewhere and then hidden, never drawn
 * on top of another. A label must also stay inside the frame and inside the limb of the globe.
 * Candidates missing from the result are hidden. Deterministic for a given input.
 */
export function layoutLabels(
  candidates: readonly LabelCandidate[],
  frame: LabelBox,
  limb: LabelCircle | null,
): Map<string, PlacedLabel> {
  const ordered = [...candidates].sort((a, b) => a.priority - b.priority || compareIds(a.id, b.id));
  const placed = new Map<string, PlacedLabel>();
  const rects: Rect[] = [];
  for (const candidate of ordered) {
    const box = { width: candidate.width, height: candidate.height };
    for (const [left, top] of positionsFor(candidate.x, candidate.y, box)) {
      const rect = rectFor(left, top, box);
      if (rect.left < EDGE_MARGIN_PX || rect.top < EDGE_MARGIN_PX) {
        continue;
      }
      if (
        rect.right > frame.width - EDGE_MARGIN_PX ||
        rect.bottom > frame.height - EDGE_MARGIN_PX
      ) {
        continue;
      }
      if (limb !== null && !insideCircle(rect, limb, EDGE_MARGIN_PX)) {
        continue;
      }
      if (rects.some((other) => overlaps(rect, other, LABEL_PADDING_PX))) {
        continue;
      }
      rects.push(rect);
      placed.set(candidate.id, { left, top });
      break;
    }
  }
  return placed;
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Label priority for a place: active places first, then cited over probable, then the more
 * precise places. Lower wins.
 */
export function labelPriority(input: {
  active: boolean;
  cited: boolean;
  precisionRank: number;
}): number {
  return (input.active ? 0 : 1000) + (input.cited ? 0 : 100) + input.precisionRank * 10;
}
