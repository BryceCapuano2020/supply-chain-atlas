import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';
import { testKettleBundle } from '../../test/fixtures/kettle';

import { buildJourney } from './buildJourney';
import { segmentOf, stepSegments } from './segments';

describe('stepSegments', () => {
  it('makes one segment for the intro and its explode, one per part, and one for the overview', () => {
    const segments = stepSegments(buildJourney(testBikeBundle));
    expect(segments.map((segment) => [segment.label, segment.steps])).toEqual([
      ['Intro', [0, 1]],
      ['Frame', [2, 3]],
      ['Wheelset', [4]],
      ['Overview', [5]],
    ]);
  });

  it('gives a kettle its two parts, each named after the part', () => {
    const segments = stepSegments(buildJourney(testKettleBundle));
    expect(segments.map((segment) => segment.label)).toEqual([
      'Intro',
      'Heating element',
      'Body',
      'Overview',
    ]);
  });

  it('finds the segment that holds a step', () => {
    const segments = stepSegments(buildJourney(testBikeBundle));
    expect(segmentOf(segments, 3)).toBe(1);
    expect(segmentOf(segments, 99)).toBe(-1);
  });
});
