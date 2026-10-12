import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';

import { buildJourney } from './buildJourney';
import {
  readerDestination,
  readerDestinationLabel,
  readerParts,
  readerPosition,
  readerStops,
} from './readerNavigation';

const steps = buildJourney(testBikeBundle);

describe('reader navigation', () => {
  it('groups the existing stable part and material step IDs', () => {
    const parts = readerParts(steps);
    expect(parts.length).toBe(2);
    expect(parts.every((part) => steps[part.makerIndex]?.kind === 'part')).toBe(true);
    expect(
      parts.every(
        (part) => part.materialsIndex === null || steps[part.materialsIndex]?.kind === 'materials',
      ),
    ).toBe(true);
  });

  it('keeps intro, explode, and overview out of the primary reader sequence', () => {
    const stops = readerStops(steps);
    expect(stops).not.toContain(steps.findIndex((step) => step.id === 'intro'));
    expect(stops).not.toContain(steps.findIndex((step) => step.id === 'explode'));
    expect(stops).not.toContain(steps.findIndex((step) => step.kind === 'overview'));
    expect(steps.find((step) => step.id === 'intro')?.id).toBe('intro');
    expect(steps.find((step) => step.id === 'explode')?.id).toBe('explode');
    expect(steps.find((step) => step.kind === 'overview')?.id).toBe('overview');
  });

  it('uses contextual next destinations across question and part boundaries', () => {
    const parts = readerParts(steps);
    const first = parts[0];
    const second = parts[1];
    if (first === undefined || second === undefined || first.materialsIndex === null) {
      throw new Error('The fixture needs two parts with material questions');
    }
    expect(readerDestination(steps, first.makerIndex, 1)).toBe(first.materialsIndex);
    expect(readerDestinationLabel(steps, first.materialsIndex)).toBe(
      `Materials for ${first.label}`,
    );
    expect(readerDestination(steps, first.materialsIndex, 1)).toBe(second.makerIndex);
    expect(readerDestinationLabel(steps, second.makerIndex)).toBe(second.label);
  });

  it('counts the selected part rather than the legacy journey step', () => {
    const parts = readerParts(steps);
    const second = parts[1];
    if (second === undefined) throw new Error('The fixture needs two reader parts');
    expect(readerPosition(steps, second.makerIndex)).toEqual({ part: 2, total: 2 });
    expect(readerPosition(steps, 0)).toBeNull();
  });

  it('starts from orientation with the first part and never wraps backward to the last part', () => {
    const intro = steps.findIndex((step) => step.kind === 'intro');
    expect(readerDestination(steps, intro, 1)).toBe(readerParts(steps)[0]?.makerIndex);
    expect(readerDestination(steps, intro, -1)).toBeNull();
  });
});
