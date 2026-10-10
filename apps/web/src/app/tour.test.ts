import { describe, expect, it } from 'vitest';

import { tourReducer, tourRuns, TOUR_DWELL_MS, type TourState } from './tour';

const start: TourState = { index: 0, requested: false };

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

  it('moves on one cluster when the reader presses the indicator, and asks for the tour to run', () => {
    const next = tourReducer(2)(start, { type: 'request' });
    expect(next).toEqual({ index: 1, requested: true });
  });

  it('ends a request when the journey is paused, and keeps the cluster on show', () => {
    const requested: TourState = { index: 1, requested: true };
    expect(tourReducer(2)(requested, { type: 'pause' })).toEqual({ index: 1, requested: false });
    expect(tourReducer(2)(start, { type: 'pause' })).toBe(start);
  });

  it('returns to the largest cluster, with no request, for a new step', () => {
    expect(tourReducer(4)({ index: 3, requested: true }, { type: 'reset' })).toEqual(start);
  });

  it('stays on the only cluster when there is just one', () => {
    expect(tourReducer(1)(start, { type: 'advance' }).index).toBe(0);
  });

  it('resets to the whole globe when there are no clusters', () => {
    expect(tourReducer(0)({ index: 2, requested: true }, { type: 'advance' })).toEqual(start);
  });
});

describe('tourRuns', () => {
  it('runs only with more than one cluster', () => {
    expect(tourRuns({ count: 1, playing: true, requested: false })).toBe(false);
    expect(tourRuns({ count: 0, playing: true, requested: true })).toBe(false);
  });

  it('runs while the journey is playing', () => {
    expect(tourRuns({ count: 2, playing: true, requested: false })).toBe(true);
  });

  it('runs after the reader asks for it, even while paused', () => {
    expect(tourRuns({ count: 2, playing: false, requested: true })).toBe(true);
  });

  it('is still while paused and not asked for', () => {
    expect(tourRuns({ count: 3, playing: false, requested: false })).toBe(false);
  });

  it('dwells about 3.5 seconds on each cluster', () => {
    expect(TOUR_DWELL_MS).toBe(3500);
  });
});
