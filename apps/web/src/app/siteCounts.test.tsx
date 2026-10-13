import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { buildJourney, JourneyCaption } from '../features/journey';
import { testBikeBundle } from '../test/fixtures/bundle';

describe('overview and opening reading states', () => {
  it('keeps the scope statement without adding evidence counters', () => {
    const steps = buildJourney(testBikeBundle);
    const overview = steps.find((step) => step.kind === 'overview');
    if (overview === undefined) throw new Error('no overview step');
    render(<JourneyCaption step={overview} />);
    const band = screen.getByRole('region', { name: 'Current finding' });
    expect(band).toHaveTextContent(
      /No candidate site is on record for this fictional test object\./,
    );
    expect(band).not.toHaveTextContent(
      /\d+ cited|\d+ context|\b(?:one|two|three|four|five|\d+) open questions?/i,
    );
  });

  it('opens on the build summary without repeating the product title', () => {
    const intro = buildJourney(testBikeBundle)[0];
    if (intro === undefined) throw new Error('no intro step');
    render(<JourneyCaption step={intro} />);
    const band = screen.getByRole('region', { name: 'Current finding' });
    expect(band).toHaveTextContent('Explore the parts');
    expect(band).toHaveTextContent(testBikeBundle.summary ?? '');
    expect(screen.getByRole('heading', { name: 'Explore the parts' })).toBeInTheDocument();
    expect(screen.queryByText(testBikeBundle.title)).not.toBeInTheDocument();
  });
});
