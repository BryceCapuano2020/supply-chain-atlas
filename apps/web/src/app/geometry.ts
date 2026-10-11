export interface Point {
  x: number;
  y: number;
}

export interface ConnectorCandidate {
  id: string;
  /** Position in px relative to the stage. */
  x: number;
  y: number;
  /** True on the near side of the globe. */
  visible: boolean;
  /** Cosine of the angle to the camera direction. Higher is nearer the viewer. */
  facing: number;
}

/** Connectors drawn at once. Beyond this, only the nearest-to-camera places are connected. */
export const MAX_CONNECTORS = 8;
/** Below this stage width the connectors are not drawn at all. */
export const CONNECTOR_MIN_WIDTH_PX = 900;

const BOW_SHARE = 0.14;
const BOW_MAX_PX = 60;
/** The recording's leaders bow further, so a line down into a tall plate reads as a curve, not a drop. */
const RECORD_BOW_SHARE = 0.3;
const RECORD_BOW_MAX_PX = 150;
/** Space kept between a leader and the edge of the part it leaves, in px. */
const LEAVE_GAP_PX = 2;
/** Radius of the ring each leader ends on, the same as the mark it meets on the globe, in px. */
const RING_RADIUS_PX = { site: 6, cited: 4.5, probable: 4.5 } as const;

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The radius, in px, of the ring a leader of this kind ends on. */
export function ringRadius(kind: 'cited' | 'probable' | 'site'): number {
  return RING_RADIUS_PX[kind];
}

/**
 * Where a leader leaves a part: on the edge of the part's box, in the direction of the place it
 * joins. Leaders then fan out from the whole outline of the part, not from one point.
 */
export function leaderStart(box: Box, centre: Point, toward: Point): Point {
  const dx = toward.x - centre.x;
  const dy = toward.y - centre.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) {
    return centre;
  }
  // The fraction of the way from the centre to the box's edge, along the ray to the place.
  const right = box.left + box.width;
  const bottom = box.top + box.height;
  let reach = Number.POSITIVE_INFINITY;
  if (dx > 1e-9) {
    reach = Math.min(reach, (right - centre.x) / dx);
  } else if (dx < -1e-9) {
    reach = Math.min(reach, (box.left - centre.x) / dx);
  }
  if (dy > 1e-9) {
    reach = Math.min(reach, (bottom - centre.y) / dy);
  } else if (dy < -1e-9) {
    reach = Math.min(reach, (box.top - centre.y) / dy);
  }
  if (reach >= 1) {
    return centre;
  }
  const step = Math.max(0, reach * length - LEAVE_GAP_PX) / length;
  return { x: centre.x + dx * step, y: centre.y + dy * step };
}

/** Where a leader ends: on the edge of the ring around its place, not at the place's centre. */
export function leaderEnd(target: Point, from: Point, radius: number): Point {
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length <= radius) {
    return target;
  }
  return {
    x: target.x - (dx / length) * radius,
    y: target.y - (dy / length) * radius,
  };
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * SVG path for a leader line from a part to a place. A quadratic curve bows gently to one side
 * so parallel leaders read as separate lines. Zero-length input gives a bare move.
 */
export function connectorPath(from: Point, to: Point, record = false): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) {
    return `M${round(from.x)} ${round(from.y)}`;
  }
  const bow = record
    ? Math.min(RECORD_BOW_MAX_PX, length * RECORD_BOW_SHARE)
    : Math.min(BOW_MAX_PX, length * BOW_SHARE);
  const midX = (from.x + to.x) / 2 - (dy / length) * bow;
  const midY = (from.y + to.y) / 2 + (dx / length) * bow;
  return `M${round(from.x)} ${round(from.y)} Q${round(midX)} ${round(midY)} ${round(to.x)} ${round(to.y)}`;
}

/**
 * The places to connect this frame: visible on the near side, nearest the camera first, at most
 * `max` of them. Ties fall back to id so the choice never flickers between frames.
 */
export function chooseConnectors<T extends ConnectorCandidate>(
  candidates: readonly T[],
  max: number = MAX_CONNECTORS,
): T[] {
  return candidates
    .filter((candidate) => candidate.visible && candidate.facing > 0)
    .sort((a, b) => b.facing - a.facing || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, max);
}
