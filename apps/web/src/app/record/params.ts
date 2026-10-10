/** The recording's two compositions: 16 by 9 for a wide frame, 4 by 5 for a feed. */
export type RecordAspect = '16x9' | '4x5';

export interface RecordParams {
  aspect: RecordAspect;
  /** A frozen time, in ms, for a capture; null plays the composition live. */
  t: number | null;
  /** False stops on the closing card instead of looping. */
  loop: boolean;
}

/**
 * The recording's options from its query: `aspect` (16x9 by default, or 4x5), `t` (a frozen time in ms),
 * and `loop=0` (stop on the closing card). Anything else takes its default.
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
  };
}
