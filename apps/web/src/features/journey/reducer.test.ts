import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';

import { buildJourney } from './buildJourney';
import { journeyReducer } from './reducer';

import type { JourneyState } from './reducer';

const steps = buildJourney(testBikeBundle);
const last = steps.length - 1;
const reduce = journeyReducer(steps);

const at = (index: number, playing = false): JourneyState => ({ index, playing });

describe('journeyReducer', () => {
  it('next and prev move one step and keep the playing flag', () => {
    expect(reduce(at(0), { type: 'next' })).toEqual(at(1));
    expect(reduce(at(0, true), { type: 'next' })).toEqual(at(1, true));
    expect(reduce(at(2), { type: 'prev' })).toEqual(at(1));
    expect(reduce(at(2, true), { type: 'prev' })).toEqual(at(1, true));
  });

  it('prev clamps at the first step', () => {
    expect(reduce(at(0), { type: 'prev' })).toEqual(at(0));
    expect(reduce(at(0, true), { type: 'prev' })).toEqual(at(0, true));
  });

  it('next on the last step while playing pauses there', () => {
    expect(reduce(at(last, true), { type: 'next' })).toEqual(at(last, false));
  });

  it('next on the last step while paused stays put and paused', () => {
    expect(reduce(at(last), { type: 'next' })).toEqual(at(last));
  });

  it('next reaches the last step without pausing', () => {
    expect(reduce(at(last - 1, true), { type: 'next' })).toEqual(at(last, true));
  });

  it('goto clamps to the step range and keeps the playing flag', () => {
    expect(reduce(at(0), { type: 'goto', index: 3 })).toEqual(at(3));
    expect(reduce(at(0, true), { type: 'goto', index: 3 })).toEqual(at(3, true));
    expect(reduce(at(2), { type: 'goto', index: -4 })).toEqual(at(0));
    expect(reduce(at(2), { type: 'goto', index: last + 10 })).toEqual(at(last));
  });

  it('play starts playback from the current step', () => {
    expect(reduce(at(3), { type: 'play' })).toEqual(at(3, true));
  });

  it('play on the last step restarts from the first', () => {
    expect(reduce(at(last), { type: 'play' })).toEqual(at(0, true));
  });

  it('pause stops playback without moving', () => {
    expect(reduce(at(4, true), { type: 'pause' })).toEqual(at(4, false));
    expect(reduce(at(4), { type: 'pause' })).toEqual(at(4, false));
  });

  it('toggle flips playback, and restarts from the first step when at the end', () => {
    expect(reduce(at(4), { type: 'toggle' })).toEqual(at(4, true));
    expect(reduce(at(4, true), { type: 'toggle' })).toEqual(at(4, false));
    expect(reduce(at(last), { type: 'toggle' })).toEqual(at(0, true));
  });

  it('clamps an index that is already out of range', () => {
    expect(reduce(at(99), { type: 'next' })).toEqual(at(last, false));
    expect(reduce(at(99), { type: 'prev' })).toEqual(at(last));
    expect(reduce(at(99, true), { type: 'pause' })).toEqual(at(last, false));
  });

  it('with no steps, every action rests at index 0 and paused', () => {
    const empty = journeyReducer([]);
    for (const action of [
      { type: 'next' },
      { type: 'prev' },
      { type: 'goto', index: 2 },
      { type: 'play' },
      { type: 'toggle' },
    ] as const) {
      expect(empty(at(0, true), action)).toEqual(at(0, false));
    }
  });

  it('does not mutate the state it was given', () => {
    const state = at(1, true);
    reduce(state, { type: 'next' });
    expect(state).toEqual(at(1, true));
  });
});
