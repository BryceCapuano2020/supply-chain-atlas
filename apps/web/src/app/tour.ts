/** How long the globe holds each cluster before it moves to the next. */
export const TOUR_DWELL_MS = 3500;

export interface TourState {
  /** The cluster on show, zero-based. */
  index: number;
  /** True once the reader has pressed the indicator: the tour then runs even while paused. */
  requested: boolean;
}

export type TourAction =
  | { type: 'advance' }
  | { type: 'retreat' }
  | { type: 'request' }
  | { type: 'pause' }
  | { type: 'reset' };

/**
 * Cluster tour. The reader's press on the indicator moves on one cluster and asks for the tour to
 * run, so it keeps going while the journey is paused. A pause, or a new step, ends the request.
 */
export function tourReducer(count: number) {
  return (state: TourState, action: TourAction): TourState => {
    if (count <= 0) {
      return state.index === 0 && !state.requested ? state : { index: 0, requested: false };
    }
    switch (action.type) {
      case 'advance':
        return { ...state, index: (state.index + 1) % count };
      case 'retreat':
        return { ...state, index: (state.index - 1 + count) % count };
      case 'request':
        return { index: (state.index + 1) % count, requested: true };
      case 'pause':
        return state.requested ? { ...state, requested: false } : state;
      case 'reset':
        return { index: 0, requested: false };
    }
  };
}

/**
 * Whether the tour is moving on its own: more than one cluster, and the journey is playing or the
 * reader asked for it. Under reduced motion the reader switches clusters by hand, so it never runs
 * unless the journey is playing, and then it cuts rather than eases.
 */
export function tourRuns(input: { count: number; playing: boolean; requested: boolean }): boolean {
  return input.count > 1 && (input.playing || input.requested);
}
