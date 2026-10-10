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
  /**
   * Set when the label had to move away from its dot: the point on the label nearest the dot, where
   * a leader tick joins it. Null when the label sits beside its dot.
   */
  leader: { x: number; y: number } | null;
}

/** Space a label keeps from its own dot when it sits beside it, in px. */
export const DOT_GAP_PX = 7;
/** A label may sit no further than this from its dot. A label with no free spot here is dropped. */
export const LABEL_REACH_PX = 40;
/** Space kept between two labels, in px. */
const LABEL_PADDING_PX = 3;
/** Space kept between a label and the frame edge or the limb, in px. */
const EDGE_MARGIN_PX = 3;

/** Distances from the dot tried in turn, in px. The first ring is beside the dot. */
const RINGS_PX = [DOT_GAP_PX, 14, 22, 31, LABEL_REACH_PX] as const;
/**
 * Directions tried on the first ring, in screen degrees (y runs down): right, left, above, below,
 * then the corners. Later rings take every 30 degrees.
 */
const FIRST_RING_DEG = [0, 180, 270, 90, 315, 225, 135, 45] as const;
/** A direction within this of an axis centres the label on that axis, so cardinal labels stay level. */
const AXIS_SNAP = 0.25;

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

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

/** The point of a rectangle nearest to a dot. */
function nearestPoint(rect: Rect, x: number, y: number): { x: number; y: number } {
  return {
    x: Math.min(rect.right, Math.max(rect.left, x)),
    y: Math.min(rect.bottom, Math.max(rect.top, y)),
  };
}

interface Spot {
  left: number;
  top: number;
  ring: number;
}

/**
 * Every spot a label may take around its dot, nearest first. In a direction `u`, the point `ring
 * distance` from the dot is where the label's near corner goes, so the label lies away from the
 * dot and its nearest point is that distance away. Cardinal directions centre the label on the
 * dot's axis, which gives the usual side positions.
 */
export function spotsAround(x: number, y: number, box: LabelBox): Spot[] {
  const spots: Spot[] = [];
  RINGS_PX.forEach((distance, ring) => {
    const angles =
      ring === 0 ? FIRST_RING_DEG : Array.from({ length: 12 }, (_, index) => index * 30);
    for (const angle of angles) {
      const ux = Math.cos((angle * Math.PI) / 180);
      const uy = Math.sin((angle * Math.PI) / 180);
      const nearX = x + ux * distance;
      const nearY = y + uy * distance;
      const left =
        Math.abs(ux) < AXIS_SNAP ? nearX - box.width / 2 : ux > 0 ? nearX : nearX - box.width;
      const top =
        Math.abs(uy) < AXIS_SNAP ? nearY - box.height / 2 : uy > 0 ? nearY : nearY - box.height;
      spots.push({ left, top, ring });
    }
  });
  return spots;
}

/**
 * Places labels next to their dots without overlap. Candidates are taken in priority order. Each
 * label tries the spots around its dot, nearest first, and takes the first one that is clear of
 * the other labels, inside the frame and inside the limb. A label that moved away from its dot
 * gets a leader. A label with no clear spot within LABEL_REACH_PX is left out of the result, so
 * the caller can count it. Deterministic for a given input.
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
    for (const spot of spotsAround(candidate.x, candidate.y, box)) {
      const rect = rectFor(spot.left, spot.top, box);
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
      placed.set(candidate.id, {
        left: spot.left,
        top: spot.top,
        leader: spot.ring === 0 ? null : nearestPoint(rect, candidate.x, candidate.y),
      });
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
