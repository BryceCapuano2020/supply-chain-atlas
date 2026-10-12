import type { JourneyStep } from './buildJourney';

export interface JourneyState {
  index: number;
}

export type JourneyAction = { type: 'next' } | { type: 'prev' } | { type: 'goto'; index: number };

/** Reader-led step navigation. Indexes always stay within the journey. */
export function journeyReducer(
  steps: readonly JourneyStep[],
): (state: JourneyState, action: JourneyAction) => JourneyState {
  const last = Math.max(0, steps.length - 1);
  const clamp = (index: number): number => Math.min(Math.max(index, 0), last);
  return (state, action) => {
    if (steps.length === 0) return { index: 0 };
    switch (action.type) {
      case 'next':
        return { index: clamp(state.index + 1) };
      case 'prev':
        return { index: clamp(state.index - 1) };
      case 'goto':
        return { index: clamp(action.index) };
    }
  };
}
