/** Where the globe is looked at: the centre of the view, and how far the sphere is zoomed (see framing.ts). */
export interface CameraView {
  lat: number;
  lon: number;
  zoom: number;
}

/** Wraps a longitude into [-180, 180). */
export function wrapLon(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

/** The signed change in longitude from `from` to `to` the short way round, in [-180, 180). */
export function lonDelta(from: number, to: number): number {
  return wrapLon(to - from);
}

/** Ease in and out: slow at both ends, so a turn starts and lands without a jolt. */
export function easeInOutCubic(progress: number): number {
  const t = Math.min(1, Math.max(0, progress));
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/**
 * The view part of the way from `from` to `to`. Longitude turns the short way round, latitude moves
 * straight, and zoom is interpolated on a ratio, so the sphere grows at an even rate.
 */
export function viewAt(from: CameraView, to: CameraView, progress: number): CameraView {
  const t = easeInOutCubic(progress);
  return {
    lat: from.lat + (to.lat - from.lat) * t,
    lon: wrapLon(from.lon + lonDelta(from.lon, to.lon) * t),
    zoom: from.zoom * (to.zoom / from.zoom) ** t,
  };
}

/**
 * The camera's position over time. A new target starts from wherever the camera is at that moment, so
 * an interrupted move turns on from its own point rather than jumping. A zero duration moves at once.
 */
export class CameraAnimator {
  private target: CameraView;
  private from: CameraView | null = null;
  private start = 0;
  private duration = 0;

  constructor(initial: CameraView) {
    this.target = initial;
  }

  /** The view at time `now` (ms, on the same clock as the start of each move). */
  value(now: number): CameraView {
    if (this.from === null) {
      return this.target;
    }
    const progress = (now - this.start) / this.duration;
    if (progress >= 1) {
      this.from = null;
      return this.target;
    }
    return viewAt(this.from, this.target, progress);
  }

  /** True while a move is still in progress at `now`. */
  moving(now: number): boolean {
    return this.from !== null && now - this.start < this.duration;
  }

  /** Turns to `target`, over `duration` ms from `now`. Zero or less moves at once. */
  retarget(target: CameraView, now: number, duration: number): void {
    const from = this.value(now);
    this.target = target;
    if (duration <= 0) {
      this.from = null;
      return;
    }
    this.from = from;
    this.start = now;
    this.duration = duration;
  }

  /** Sets the view with no move, for turning by hand or by the slow rotation. */
  settle(view: CameraView): void {
    this.target = view;
    this.from = null;
  }
}
