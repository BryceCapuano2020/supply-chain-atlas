import { useEffect, useRef } from 'react';

import { readStepHash, stepHash } from './hash';

import type { JourneyAction } from '../features/journey';

interface StepHashInput {
  /** The step ids in journey order. */
  stepIds: readonly string[];
  /** The step on show, whose id the hash follows. */
  currentId: string;
  dispatch: (action: JourneyAction) => void;
  /** False in the recording view, where the hash is left alone. */
  enabled: boolean;
}

/**
 * Keeps the journey and the URL hash in step. A step named in the hash opens the journey paused on
 * that step, when the page loads. Back, forward and pasted links move the journey too. The hash
 * follows each step, and is written only when it differs, so it never loops.
 */
export function useStepHash({ stepIds, currentId, dispatch, enabled }: StepHashInput): void {
  const restoredRef = useRef(false);

  useEffect(() => {
    if (restoredRef.current || !enabled) {
      return;
    }
    restoredRef.current = true;
    const id = readStepHash(window.location.hash, stepIds);
    if (id === null) {
      return;
    }
    dispatch({ type: 'pause' });
    dispatch({ type: 'goto', index: stepIds.indexOf(id) });
  }, [dispatch, stepIds, enabled]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const onHashChange = () => {
      const id = readStepHash(window.location.hash, stepIds);
      if (id === null) {
        return;
      }
      dispatch({ type: 'pause' });
      dispatch({ type: 'goto', index: stepIds.indexOf(id) });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [dispatch, stepIds, enabled]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    // Section anchors and shared findings belong to the reader, not the playback clock.
    if (window.location.hash !== '' && readStepHash(window.location.hash, stepIds) === null) {
      return;
    }
    const next = stepHash(currentId);
    if (window.location.hash !== next) {
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${window.location.search}${next}`,
      );
    }
  }, [enabled, currentId, stepIds]);
}

/**
 * A step the reader chose is a history entry, so Back returns to the step before it. Autoplay never calls
 * this: it moves the journey without adding history. Other query and hash state is kept.
 */
export function pushStepHash(stepId: string): void {
  const next = stepHash(stepId);
  if (window.location.hash === next) {
    return;
  }
  window.history.pushState(
    window.history.state,
    '',
    `${window.location.pathname}${window.location.search}${next}`,
  );
}
