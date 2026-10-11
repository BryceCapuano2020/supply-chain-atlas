import { blendFrames, type Frame } from './frame';

/** The camera's move, in ms, and its easing is set by the caller (see easeInOutCubic in motion.ts). */
export const CAMERA_MS = 700;
/**
 * The active part's box is centred in the frame with at least this share of the frame as margin on every side, so
 * the crop is deliberate and no wheel or frame is cut at a plate's edge.
 */
export const CAMERA_MARGIN_SHARE = 0.12;
/** The camera never zooms past the point where less than this share of the object's width is visible. */
export const CAMERA_MIN_WIDTH_SHARE = 0.4;
/**
 * A part whose groups together cover more than this many times the largest of them is spread wide
 * (a front and a rear wheel, far apart): the camera frames one group, not the union.
 */
export const SPREAD_RATIO = 2;

/** A rectangle in illustration units, by its edges. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function boxOf(frame: Frame): Box {
  return {
    left: frame.x,
    top: frame.y,
    right: frame.x + frame.width,
    bottom: frame.y + frame.height,
  };
}

/** The smallest box holding every given box, or null for none. */
export function unionBoxes(boxes: readonly Box[]): Box | null {
  if (boxes.length === 0) {
    return null;
  }
  return boxes.reduce((all, box) => ({
    left: Math.min(all.left, box.left),
    top: Math.min(all.top, box.top),
    right: Math.max(all.right, box.right),
    bottom: Math.max(all.bottom, box.bottom),
  }));
}

function areaOf(box: Box): number {
  return (box.right - box.left) * (box.bottom - box.top);
}

/**
 * The boxes the camera frames for a part. A part whose groups sit close together is framed as one
 * region. A part whose groups are spread wide (see SPREAD_RATIO) is framed as one group: the larger,
 * and on a tie the one furthest forward, which is the right-hand side of the object. Each traced part
 * then gets a visible move, rather than a union that is the whole object.
 */
export function focusBoxesFor(focus: readonly Box[]): readonly Box[] {
  if (focus.length <= 1) {
    return focus;
  }
  const union = unionBoxes(focus);
  if (union === null || areaOf(union) <= SPREAD_RATIO * Math.max(...focus.map(areaOf))) {
    return focus;
  }
  const centreX = (box: Box) => (box.left + box.right) / 2;
  const [chosen] = [...focus].sort((a, b) => areaOf(b) - areaOf(a) || centreX(b) - centreX(a));
  return chosen === undefined ? focus : [chosen];
}

/**
 * The camera frame for an active part: the part's box (its groups' union, or the one group of a spread-wide part) is
 * centred, and it fills no more than the share of the frame that leaves CAMERA_MARGIN_SHARE on each side, in the
 * plate's aspect. The frame is never narrower than CAMERA_MIN_WIDTH_SHARE of the object, so a small part keeps the
 * object around it. The frame is not clamped to the object's own edges, so the part is always centred. With no
 * active part, or when the frame would be as large as the object, the whole object's frame is returned.
 */
export function cameraFrame(input: {
  full: Frame;
  /** The boxes of the active part's groups, in illustration units. */
  focus: readonly Box[];
  /** The plate's width over its height. */
  aspect: number;
}): Frame {
  const { full } = input;
  const focus = focusBoxesFor(input.focus);
  const aspect = input.aspect > 0 ? input.aspect : full.width / full.height;
  const region = unionBoxes(focus);
  if (focus.length === 0 || region === null) {
    return full;
  }
  const room = 1 - 2 * CAMERA_MARGIN_SHARE;
  const width = Math.max(
    (region.right - region.left) / room,
    ((region.bottom - region.top) / room) * aspect,
    CAMERA_MIN_WIDTH_SHARE * full.width,
  );
  const height = width / aspect;
  if (width >= full.width || height >= full.height) {
    return full;
  }
  const centreX = (region.left + region.right) / 2;
  const centreY = (region.top + region.bottom) / 2;
  return { x: centreX - width / 2, y: centreY - height / 2, width, height };
}

/** A camera move between two frames, started at `start` and taking `duration` ms. */
export interface CameraTween {
  from: Frame;
  to: Frame;
  start: number;
  duration: number;
}

/** The frame a tween shows at `now`, eased by `ease` (a function of progress 0 to 1). */
export function tweenAt(tween: CameraTween, now: number, ease: (t: number) => number): Frame {
  if (tween.duration <= 0) {
    return tween.to;
  }
  const progress = Math.min(1, Math.max(0, (now - tween.start) / tween.duration));
  return blendFrames(tween.from, tween.to, ease(progress));
}
