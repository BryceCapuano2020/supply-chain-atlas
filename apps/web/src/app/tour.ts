/** How long the globe holds each cluster during explicit playback. */
export const TOUR_DWELL_MS = 3500;

export interface TourState {
  /** The cluster on show, zero-based. */
  index: number;
}

export type TourAction = { type: 'advance' } | { type: 'retreat' } | { type: 'reset' };

/** Manual cluster browsing changes the view without starting playback. */
export function tourReducer(count: number) {
  return (state: TourState, action: TourAction): TourState => {
    if (count <= 0) {
      return state.index === 0 ? state : { index: 0 };
    }
    switch (action.type) {
      case 'advance':
        return { index: (state.index + 1) % count };
      case 'retreat':
        return { index: (state.index - 1 + count) % count };
      case 'reset':
        return { index: 0 };
    }
  };
}

/** The journey's Play/Pause control owns all automatic cluster movement. */
export function tourRuns(input: { count: number; playing: boolean }): boolean {
  return input.count > 1 && input.playing;
}
