export interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Widens one side of a frame, around its centre, until it has the shape of the plate it fills.
 * The drawing then fills the plate in its binding direction, and nothing is left letterboxed.
 */
export function fitFrameToAspect(frame: Frame, aspect: number | null): Frame {
  if (aspect === null || !Number.isFinite(aspect) || aspect <= 0) {
    return frame;
  }
  const cx = frame.x + frame.width / 2;
  const cy = frame.y + frame.height / 2;
  if (frame.width / frame.height < aspect) {
    const width = frame.height * aspect;
    return { x: cx - width / 2, y: frame.y, width, height: frame.height };
  }
  const height = frame.width / aspect;
  return { x: frame.x, y: cy - height / 2, width: frame.width, height };
}
