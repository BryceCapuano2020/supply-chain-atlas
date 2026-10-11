import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';
import { testKettleBundle } from '../../test/fixtures/kettle';

import { buildJourney } from './buildJourney';
import {
  LABEL_CHAR_PX,
  partSegmentCount,
  segmentOf,
  segmentWeight,
  stepSegments,
  TICK_MIN_PX,
} from './segments';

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

describe('segmentWeight', () => {
  it('asks an inactive segment for its label, and never less than two 24 px ticks', () => {
    expect(segmentWeight('Ax', null)).toBe(2 * TICK_MIN_PX);
    expect(segmentWeight('Frame', null)).toBeCloseTo(5 * LABEL_CHAR_PX + 16, 5);
    expect(segmentWeight('Rear derailleur', null)).toBeCloseTo(15 * LABEL_CHAR_PX + 16, 5);
  });

  it('asks the active segment for both beat names side by side, each as wide as its own name needs', () => {
    const weight = segmentWeight('Frame', ['Who makes it', 'What it is made of']);
    expect(weight).toBeCloseTo(2 * (18 * LABEL_CHAR_PX + 16), 5);
    expect(weight).toBeGreaterThan(segmentWeight('Frame', null));
  });

  it('never asks less than the label, so a long name keeps its room', () => {
    const label = 'A very long traced part name that goes on';
    expect(segmentWeight(label, ['Who makes it', 'What it is made of'])).toBeGreaterThanOrEqual(
      label.length * LABEL_CHAR_PX,
    );
  });
});

describe('partSegmentCount', () => {
  it('counts only the traced parts, not the intro or the overview', () => {
    expect(partSegmentCount(stepSegments(buildJourney(testBikeBundle)))).toBe(2);
    expect(partSegmentCount(stepSegments(buildJourney(testKettleBundle)))).toBe(2);
  });
});
