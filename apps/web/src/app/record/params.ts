/** The recording's two compositions: 16 by 9 for a wide frame, 4 by 5 for a feed. */
export type RecordAspect = '16x9' | '4x5';

export interface RecordParams {
  aspect: RecordAspect;
  /** A starting time in ms; preview opens paused here, and capture holds this frame. */
  t: number | null;
  /** False stops on the closing card instead of looping. */
  loop: boolean;
  /** True only when a frame is being rendered for capture; preview chrome is omitted. */
  capture: boolean;
}

/**
 * The recording's options from its query: `aspect` (16x9 by default, or 4x5), `t` (a starting time in ms),
 * `loop=0` (stop on the closing card), and `capture=1` (omit preview controls). Anything else takes its default.
 */
export function readRecordParams(search: string): RecordParams {
  const params = new URLSearchParams(search);
  const aspect: RecordAspect = params.get('aspect') === '4x5' ? '4x5' : '16x9';
  const raw = params.get('t');
  const parsed = raw === null || raw.trim() === '' ? Number.NaN : Number(raw);
  return {
    aspect,
    t: Number.isFinite(parsed) && parsed >= 0 ? parsed : null,
    loop: params.get('loop') !== '0',
    capture: params.get('capture') === '1',
  };
}
