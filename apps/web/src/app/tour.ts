export interface TourState {
  /** The cluster on show, zero-based. */
  index: number;
}

export type TourAction = { type: 'advance' } | { type: 'retreat' } | { type: 'reset' };

/** Manual cluster browsing changes the view one stop at a time. */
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
