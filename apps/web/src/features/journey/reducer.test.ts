import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';

import { buildJourney } from './buildJourney';
import { journeyReducer } from './reducer';

const steps = buildJourney(testBikeBundle);
const last = steps.length - 1;
const reduce = journeyReducer(steps);

describe('journeyReducer', () => {
  it('moves one finding at a time', () => {
    expect(reduce({ index: 0 }, { type: 'next' })).toEqual({ index: 1 });
    expect(reduce({ index: 2 }, { type: 'prev' })).toEqual({ index: 1 });
  });

  it('clamps previous and next at the journey boundaries', () => {
    expect(reduce({ index: 0 }, { type: 'prev' })).toEqual({ index: 0 });
    expect(reduce({ index: last }, { type: 'next' })).toEqual({ index: last });
  });

  it('clamps a direct selection to the available steps', () => {
    expect(reduce({ index: 0 }, { type: 'goto', index: -4 })).toEqual({ index: 0 });
    expect(reduce({ index: 0 }, { type: 'goto', index: last + 10 })).toEqual({ index: last });
  });

  it('returns to the first index for an empty journey', () => {
    expect(journeyReducer([])({ index: 99 }, { type: 'next' })).toEqual({ index: 0 });
  });

  it('does not mutate the state it was given', () => {
    const state = { index: 1 };
    reduce(state, { type: 'next' });
    expect(state).toEqual({ index: 1 });
  });
});
