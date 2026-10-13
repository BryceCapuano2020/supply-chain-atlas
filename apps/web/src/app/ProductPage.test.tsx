import { describe, expect, it } from 'vitest';

import { buildJourney } from '../features/journey';
import { testBikeBundle } from '../test/fixtures/bundle';

import { stepAnnouncement } from './ProductPage';

const steps = buildJourney(testBikeBundle);

describe('stepAnnouncement', () => {
  it('announces the selected part and its question in reader terms', () => {
    expect(stepAnnouncement(steps, 2)).toBe('Part 1 of 2: Frame, Maker and factory');
    expect(stepAnnouncement(steps, 3)).toBe('Part 1 of 2: Frame, Materials');
  });

  it('announces orientation without exposing the legacy journey count', () => {
    expect(stepAnnouncement(steps, 0)).toBe('Explore the parts');
    expect(stepAnnouncement(steps, steps.length - 1)).toBe('Build overview');
  });

  it('returns no announcement for a missing step', () => {
    expect(stepAnnouncement([], 0)).toBe('');
  });
});
