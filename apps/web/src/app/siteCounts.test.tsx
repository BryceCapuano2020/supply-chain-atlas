import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { buildJourney, glanceFor, JourneyCaption } from '../features/journey';
import { testBikeBundle } from '../test/fixtures/bundle';

describe('the intro and the overview, as a reader sees them', () => {
  it('renders the overview and the intro with one site count and no retired phrase', () => {
    const steps = buildJourney(testBikeBundle);
    const overview = steps.find((step) => step.kind === 'overview');
    if (overview === undefined) {
      throw new Error('no overview step');
    }
    const { unmount } = render(
      <JourneyCaption
        step={overview}
        index={steps.indexOf(overview)}
        total={steps.length}
        glance={glanceFor(testBikeBundle, overview)}
        onOpenEvidence={() => undefined}
      />,
    );
    const band = screen.getByRole('region', { name: 'Current step' });
    expect(band).toHaveTextContent(
      /No candidate site is on record for this fictional test object\./,
    );
    unmount();

    const intro = steps[0];
    if (intro === undefined) {
      throw new Error('no intro step');
    }
    render(
      <JourneyCaption
        step={intro}
        index={0}
        total={steps.length}
        onOpenEvidence={() => undefined}
      />,
    );
    const introBand = screen.getByRole('region', { name: 'Current step' });
    expect(introBand).toHaveTextContent(testBikeBundle.summary ?? '');
    for (const phrase of [
      'places we can name',
      'no source would tell us',
      'most in',
      'may come from',
      'operates',
    ]) {
      expect(introBand).not.toHaveTextContent(phrase);
    }
  });
});
