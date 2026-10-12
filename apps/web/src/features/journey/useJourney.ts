import { useMemo, useReducer } from 'react';

import { journeyReducer } from './reducer';

import type { JourneyStep } from './buildJourney';
import type { JourneyAction, JourneyState } from './reducer';

const INITIAL: JourneyState = { index: 0 };

/** A finding changes only after an explicit reader action; the study has no playback clock. */
export function useJourney(steps: readonly JourneyStep[]): {
  state: JourneyState;
  step: JourneyStep;
  dispatch: (action: JourneyAction) => void;
} {
  const reducer = useMemo(() => journeyReducer(steps), [steps]);
  const [state, dispatch] = useReducer(reducer, INITIAL);
  const step = steps[state.index];
  if (step === undefined) throw new RangeError('useJourney needs at least one step');
  return { state, step, dispatch };
}
