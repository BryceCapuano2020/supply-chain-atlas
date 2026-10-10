import { describe, expect, it } from 'vitest';

import { buildJourney } from '../features/journey';
import { testBikeBundle } from '../test/fixtures/bundle';

import { stepAnnouncement } from './ProductPage';

describe('stepAnnouncement', () => {
  it('names the step, its number of the total, and its beat for a part', () => {
    const steps = buildJourney(testBikeBundle);
    const part = steps.findIndex((step) => step.kind === 'part');
    expect(stepAnnouncement(steps, part)).toBe(
      `Step ${part + 1} of ${steps.length}: ${steps[part]?.title}, who makes it`,
    );
  });

  it('names an overview or an intro step by its title alone', () => {
    const steps = buildJourney(testBikeBundle);
    expect(stepAnnouncement(steps, 0)).toBe(`Step 1 of ${steps.length}: ${steps[0]?.title}`);
    expect(stepAnnouncement(steps, steps.length - 1)).toBe(
      `Step ${steps.length} of ${steps.length}: ${steps[steps.length - 1]?.title}`,
    );
  });

  it('is empty for no step', () => {
    expect(stepAnnouncement([], 0)).toBe('');
  });
});
