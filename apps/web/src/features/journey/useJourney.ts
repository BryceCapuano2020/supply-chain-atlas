import { useEffect, useMemo, useReducer } from 'react';
import type { JourneyStep } from './buildJourney';
import { journeyReducer } from './reducer';
import type { JourneyAction, JourneyState } from './reducer';

const DEFAULT_INTERVAL_MS = 6000;
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function reducedMotionQuery(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return null;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY);
}

/** Playback starts on its own unless the reader has asked for reduced motion. */
function initialState(): JourneyState {
  return { index: 0, playing: !(reducedMotionQuery()?.matches ?? false) };
}

export function useJourney(
  steps: readonly JourneyStep[],
  opts: { intervalMs?: number } = {},
): { state: JourneyState; step: JourneyStep; dispatch: (action: JourneyAction) => void } {
  const intervalMs = opts.intervalMs ?? DEFAULT_INTERVAL_MS;
  const reducer = useMemo(() => journeyReducer(steps), [steps]);
  const [state, dispatch] = useReducer(reducer, null, initialState);
  const { index, playing } = state;

  // Restarts the countdown whenever the step changes, so a manual step is never cut short.
  useEffect(() => {
    if (!playing) {
      return;
    }
    const timer = window.setTimeout(() => dispatch({ type: 'next' }), intervalMs);
    return () => window.clearTimeout(timer);
  }, [playing, index, intervalMs]);

  useEffect(() => {
    const query = reducedMotionQuery();
    if (query === null) {
      return;
    }
    const onChange = (event: MediaQueryListEvent): void => {
      if (event.matches) {
        dispatch({ type: 'pause' });
      }
    };
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const step = steps[index];
  if (step === undefined) {
    throw new RangeError('useJourney needs at least one step');
  }
  return { state, step, dispatch };
}
