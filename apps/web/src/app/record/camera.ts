import type { GlobeFocus } from '../../features/globe';

/** How long the globe's camera takes to travel into a beat's view, in ms, from the start of the beat. */
export const TWEEN_MS = 700;

/** The globe's camera at one moment of a beat: the view it travels from, and how far it has travelled. */
export interface RecordCamera {
  /** The view the camera starts from: the last earlier beat's globe, or null for the whole globe. */
  from: GlobeFocus | null;
  /** How far the travel has gone, 0 at the beat's start and 1 from TWEEN_MS on. Linear in time. */
  progress: number;
}

/**
 * The camera of the beat at `index`, `local` ms into it. It starts from the globe of the last earlier beat that
 * had one, so the globe travels between beats rather than cutting. It is a pure function of the time, so a frozen
 * frame is the same whenever it is drawn.
 */
export function cameraAt(
  focuses: readonly (GlobeFocus | null)[],
  index: number,
  local: number,
): RecordCamera {
  let from: GlobeFocus | null = null;
  for (let position = index - 1; position >= 0; position -= 1) {
    const focus = focuses[position];
    if (focus !== undefined && focus !== null) {
      from = focus;
      break;
    }
  }
  const progress = Math.min(1, Math.max(0, local / TWEEN_MS));
  return { from, progress };
}
