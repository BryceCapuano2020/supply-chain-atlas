import { useEffect, useMemo, useReducer } from 'react';

import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion';

import { journeyReducer } from './reducer';

import type { JourneyStep } from './buildJourney';
import type { JourneyAction, JourneyState } from './reducer';

const DEFAULT_INTERVAL_MS = 6000;

/** The journey starts on the first step and waits for the reader. Playback is never on by default. */
const INITIAL: JourneyState = { index: 0, playing: false };

/**
 * The journey's clock. While playing it moves to the next step after `intervalMs`. The countdown
 * restarts on every step change, so a manual step is never cut short. Reduced motion pauses it.
 */
export function useJourney(
  steps: readonly JourneyStep[],
  opts: { intervalMs?: number; active?: boolean } = {},
): { state: JourneyState; step: JourneyStep; dispatch: (action: JourneyAction) => void } {
  const intervalMs = opts.intervalMs ?? DEFAULT_INTERVAL_MS;
  const reducer = useMemo(() => journeyReducer(steps), [steps]);
  const [state, dispatch] = useReducer(reducer, INITIAL);
  const { index, playing } = state;
  const active = opts.active ?? true;

  useEffect(() => {
    if (!active) {
      dispatch({ type: 'pause' });
    }
  }, [active]);

  useEffect(() => {
    if (!playing || !active) {
      return;
    }
    const timer = window.setTimeout(() => {
      dispatch({ type: 'next' });
    }, intervalMs);
    return () => {
      window.clearTimeout(timer);
    };
  }, [playing, index, intervalMs, active]);

  const reduced = usePrefersReducedMotion();
  useEffect(() => {
    if (reduced) {
      dispatch({ type: 'pause' });
    }
  }, [reduced]);

  const step = steps[index];
  if (step === undefined) {
    throw new RangeError('useJourney needs at least one step');
  }
  return { state, step, dispatch };
}
