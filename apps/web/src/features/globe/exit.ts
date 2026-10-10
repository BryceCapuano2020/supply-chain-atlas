import type { Rect } from './labels';

export interface PathSample {
  x: number;
  y: number;
  /** True while the sample is on the near side and on the plate. */
  inside: boolean;
}

/** Where a path leaves the plate for the last time it is inside: the parameter t and the point. */
export interface Leaving {
  t: number;
  x: number;
  y: number;
}

/** Bisection steps when a leaving point is searched for. Enough for sub-pixel accuracy on a 500 px plate. */
const BISECT_STEPS = 24;

/**
 * Where a path first leaves the plate after being inside it. `sample(t)` gives the path at t in [0, 1],
 * from its start to its end. The path is scanned in `steps` steps, and the crossing is found by
 * bisection. Null when the path is never inside, or never leaves.
 */
export function leavingPoint(sample: (t: number) => PathSample, steps = 96): Leaving | null {
  let insideAt: number | null = null;
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    if (sample(t).inside) {
      insideAt = t;
      continue;
    }
    if (insideAt === null) {
      continue;
    }
    let low = insideAt;
    let high = t;
    for (let step = 0; step < BISECT_STEPS; step += 1) {
      const middle = (low + high) / 2;
      if (sample(middle).inside) {
        low = middle;
      } else {
        high = middle;
      }
    }
    const point = sample(high);
    return { t: high, x: point.x, y: point.y };
  }
  return null;
}

export interface ExitBox {
  width: number;
  height: number;
}

export interface ExitFrame {
  width: number;
  height: number;
  /** The limb: a tag must lie wholly inside it. Null when the sphere is not drawn. */
  limb: { cx: number; cy: number; r: number } | null;
  /** Labels already placed; the tag keeps clear of them. */
  avoid: readonly Rect[];
}

/** The gap a tag keeps from the plate edge and from the limb, in px. */
const TAG_MARGIN_PX = 4;
/** The gap a tag keeps from a label, in px. */
const TAG_LABEL_PADDING_PX = 4;

function insideLimb(rect: Rect, limb: { cx: number; cy: number; r: number }): boolean {
  const radius = limb.r - TAG_MARGIN_PX;
  return [
    [rect.left, rect.top],
    [rect.right, rect.top],
    [rect.left, rect.bottom],
    [rect.right, rect.bottom],
  ].every(([x = 0, y = 0]) => Math.hypot(x - limb.cx, y - limb.cy) <= radius);
}

function clearOf(rect: Rect, other: Rect): boolean {
  return (
    rect.left >= other.right + TAG_LABEL_PADDING_PX ||
    rect.right + TAG_LABEL_PADDING_PX <= other.left ||
    rect.top >= other.bottom + TAG_LABEL_PADDING_PX ||
    rect.bottom + TAG_LABEL_PADDING_PX <= other.top
  );
}

/**
 * The top-left corner for an exit tag at the path's leaving point, or null when there is no room.
 * The tag starts on the leaving point and moves back along the path, toward the start, until it lies
 * inside the plate and the limb and clear of the labels. So it sits where the path leaves, never on
 * the limb line, and never over a label.
 */
export function fitExitTag(
  point: (t: number) => { x: number; y: number },
  leavingT: number,
  box: ExitBox,
  frame: ExitFrame,
  steps = 96,
): { left: number; top: number } | null {
  for (let index = 0; index <= steps; index += 1) {
    const t = leavingT * (1 - index / steps);
    const centre = point(t);
    const rect: Rect = {
      left: centre.x - box.width / 2,
      top: centre.y - box.height / 2,
      right: centre.x + box.width / 2,
      bottom: centre.y + box.height / 2,
    };
    const onPlate =
      rect.left >= TAG_MARGIN_PX &&
      rect.top >= TAG_MARGIN_PX &&
      rect.right <= frame.width - TAG_MARGIN_PX &&
      rect.bottom <= frame.height - TAG_MARGIN_PX;
    if (!onPlate) {
      continue;
    }
    if (frame.limb !== null && !insideLimb(rect, frame.limb)) {
      continue;
    }
    if (frame.avoid.some((other) => !clearOf(rect, other))) {
      continue;
    }
    return { left: rect.left, top: rect.top };
  }
  return null;
}
