import { useEffect } from 'react';

import type { JourneyAction } from '../features/journey';

/**
 * The recording view never stops: it plays, and the journey reducer loops it back to the start. The
 * journey is started again whenever it is found paused.
 */
export function useRecordView(
  record: boolean,
  playing: boolean,
  dispatch: (action: JourneyAction) => void,
): void {
  useEffect(() => {
    if (record && !playing) {
      dispatch({ type: 'play' });
    }
  }, [record, playing, dispatch]);
}
