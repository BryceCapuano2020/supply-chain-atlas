import type { JourneyStep } from './buildJourney';

export interface JourneyState {
  index: number;
  playing: boolean;
}

export type JourneyAction =
  | { type: 'next' }
  | { type: 'prev' }
  | { type: 'goto'; index: number }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'toggle' };

/**
 * Step navigation. Indexes clamp to the step range; `next` on the last step pauses; `play` on
 * the last step starts again from the first.
 */
export function journeyReducer(
  steps: readonly JourneyStep[],
): (state: JourneyState, action: JourneyAction) => JourneyState {
  const last = Math.max(0, steps.length - 1);
  const clamp = (index: number): number => Math.min(Math.max(index, 0), last);

  const apply = (state: JourneyState, action: JourneyAction): JourneyState => {
    if (steps.length === 0) {
      return { index: 0, playing: false };
    }
    switch (action.type) {
      case 'next':
        return state.index >= last
          ? { index: last, playing: false }
          : { index: state.index + 1, playing: state.playing };
      case 'prev':
        return { index: clamp(state.index - 1), playing: state.playing };
      case 'goto':
        return { index: clamp(action.index), playing: state.playing };
      case 'play':
        return { index: state.index >= last ? 0 : clamp(state.index), playing: true };
      case 'pause':
        return { index: clamp(state.index), playing: false };
      case 'toggle':
        return apply(state, { type: state.playing ? 'pause' : 'play' });
    }
  };

  return apply;
}
