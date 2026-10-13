import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';

import { buildJourney } from './buildJourney';
import { JourneyCaption } from './JourneyCaption';

const steps = buildJourney(testBikeBundle);

function stepAt(index: number) {
  const step = steps[index];
  if (step === undefined) throw new Error(`No journey step at ${index}`);
  return step;
}

function renderAt(index: number, finding?: string) {
  const step = steps[index];
  if (step === undefined) throw new Error('no step');
  return render(<JourneyCaption step={step} finding={finding} />);
}

describe('JourneyCaption', () => {
  it('puts the selected part, question and answer first', () => {
    const step = stepAt(2);
    renderAt(2, 'Shimano 105 RD-R7100. Factory unconfirmed.');
    const band = screen.getByRole('region', { name: 'Current finding' });
    expect(band).toHaveTextContent('Part 1 of 2');
    expect(band).toHaveTextContent('Maker & factory');
    expect(band).toHaveTextContent(step.title);
    expect(band).toHaveTextContent('Shimano 105 RD-R7100. Factory unconfirmed.');
  });

  it('does not repeat evidence counts or tease the next step', () => {
    renderAt(2);
    const band = screen.getByRole('region', { name: 'Current finding' });
    expect(band).not.toHaveTextContent(/\d+ cited|\d+ context|open questions?/);
    expect(band).not.toHaveTextContent(/^Next:/);
  });

  it('keeps the intro legible without repeating the product title as its heading', () => {
    renderAt(0);
    const band = screen.getByRole('region', { name: 'Current finding' });
    expect(band).toHaveTextContent('Explore the parts');
    expect(band).toHaveTextContent(testBikeBundle.summary ?? '');
  });

  it('keeps the part applicability language visible', () => {
    renderAt(3);
    const band = screen.getByRole('region', { name: 'Current finding' });
    expect(band).toHaveTextContent(/do not specify|not establish/i);
  });
});
