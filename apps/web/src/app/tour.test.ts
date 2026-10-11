import { describe, expect, it } from 'vitest';

import { tourReducer, tourRuns, TOUR_DWELL_MS, type TourState } from './tour';

const start: TourState = { index: 0 };

describe('tourReducer', () => {
  it('steps forward through the clusters and loops back to the first', () => {
    const reduce = tourReducer(3);
    let state = reduce(start, { type: 'advance' });
    expect(state.index).toBe(1);
    state = reduce(state, { type: 'advance' });
    state = reduce(state, { type: 'advance' });
    expect(state.index).toBe(0);
  });

  it('steps back, wrapping from the first cluster to the last', () => {
    const reduce = tourReducer(2);
    expect(reduce(start, { type: 'retreat' }).index).toBe(1);
  });

  it('returns to the largest cluster, for a new step', () => {
    expect(tourReducer(4)({ index: 3 }, { type: 'reset' })).toEqual(start);
  });

  it('stays on the only cluster when there is just one', () => {
    expect(tourReducer(1)(start, { type: 'advance' }).index).toBe(0);
  });

  it('resets to the whole globe when there are no clusters', () => {
    expect(tourReducer(0)({ index: 2 }, { type: 'advance' })).toEqual(start);
  });
});

describe('tourRuns', () => {
  it('runs only with more than one cluster', () => {
    expect(tourRuns({ count: 1, playing: true })).toBe(false);
    expect(tourRuns({ count: 0, playing: true })).toBe(false);
  });

  it('runs while the journey is playing', () => {
    expect(tourRuns({ count: 2, playing: true })).toBe(true);
  });

  it('is still while paused', () => {
    expect(tourRuns({ count: 3, playing: false })).toBe(false);
  });

  it('dwells about 3.5 seconds on each cluster', () => {
    expect(TOUR_DWELL_MS).toBe(3500);
  });
});
