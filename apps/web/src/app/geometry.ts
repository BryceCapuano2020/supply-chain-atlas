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

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * SVG path for a leader line from a part to a place. A quadratic curve bows gently to one side
 * so parallel leaders read as separate lines. Zero-length input gives a bare move.
 */
export function connectorPath(from: Point, to: Point): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) {
    return `M${round(from.x)} ${round(from.y)}`;
  }
  const bow = Math.min(BOW_MAX_PX, length * BOW_SHARE);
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
