import { blendFrames, type Frame } from './frame';

/** The camera's move, in ms, and its easing is set by the caller (see easeInOutCubic in motion.ts). */
export const CAMERA_MS = 700;
/** The active part and its neighbourhood fill this share of the plate, in the binding direction. */
export const CAMERA_FILL = 0.6;
/**
 * A spread-wide part's chosen group fills this share instead. A wheel is a large part of the object, so
 * at CAMERA_FILL the frame would barely move; at this share the camera visibly moves in on it.
 */
export const CAMERA_FILL_SPREAD = 0.85;
/** The camera keeps at least this share of the object's area in view, so the rest is there for context. */
export const CAMERA_MIN_SHARE = 0.35;
/** Space around the neighbourhood, as a share of the object's larger side. */
export const CAMERA_MARGIN = 0.06;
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
 * The camera frame for an active part: its groups' boxes with a margin, sized so they fill CAMERA_FILL
 * of the plate in the binding direction. The frame never shows less than CAMERA_MIN_SHARE of the
 * object in either direction, so the rest of the object stays in view for context: that clamp is what
 * keeps a small part from filling the plate. It is kept inside the whole object's frame where it can
 * be. A spread-wide part frames one of its groups (focusBoxesFor). With no active part, the whole
 * object's frame is returned.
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
  const fill = focus.length < input.focus.length ? CAMERA_FILL_SPREAD : CAMERA_FILL;
  const margin = CAMERA_MARGIN * Math.max(full.width, full.height);
  const width0 = region.right - region.left + margin * 2;
  const height0 = region.bottom - region.top + margin * 2;
  let width = Math.max(width0 / fill, (height0 / fill) * aspect);
  // A frame of the same shape holds the share of the area as the square root of the share of each side.
  const linear = Math.sqrt(CAMERA_MIN_SHARE);
  width = Math.max(width, linear * full.width, linear * full.height * aspect);
  const height = width / aspect;
  // No zoom is left to give: the part fills the object's frame, so the whole frame stays.
  if (width >= full.width || height >= full.height) {
    return full;
  }
  const centreX = (region.left + region.right) / 2;
  const centreY = (region.top + region.bottom) / 2;
  const x = clampSpan(centreX - width / 2, width, full.x, full.width);
  const y = clampSpan(centreY - height / 2, height, full.y, full.height);
  return { x, y, width, height };
}

/** Keeps a span of `size` inside [start, start + total] where it can, and centres it where it cannot. */
function clampSpan(low: number, size: number, start: number, total: number): number {
  if (size >= total) {
    return start + (total - size) / 2;
  }
  return Math.min(Math.max(low, start), start + total - size);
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
