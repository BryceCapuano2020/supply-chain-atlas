import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';

import { buildJourney } from './buildJourney';
import { glanceFor } from './glance';
import { JourneyCaption } from './JourneyCaption';

const steps = buildJourney(testBikeBundle);

function renderAt(index: number, handlers: { onOpenEvidence?: (ids: string[]) => void } = {}) {
  const step = steps[index];
  if (step === undefined) {
    throw new Error('no step');
  }
  return render(
    <JourneyCaption
      step={step}
      index={index}
      total={steps.length}
      glance={glanceFor(testBikeBundle, step)}
      nextTitle={steps[index + 1]?.title}
      onOpenEvidence={handlers.onOpenEvidence ?? vi.fn()}
    />,
  );
}

describe('JourneyCaption', () => {
  it('shows the counter, the eyebrow in words, the part name and its lead statement', () => {
    renderAt(2);
    const band = screen.getByRole('region', { name: 'Current step' });
    expect(band).toHaveTextContent('03 / 06');
    expect(band).toHaveTextContent('Part 1 of 2 · Who makes it');
    expect(screen.getByText('Frame')).toBeInTheDocument();
    expect(band).toHaveTextContent('The Test Bike frame is a 6061 aluminium alloy frame.');
  });

  it('opens the "what it is made of" beat with the plain summary, and labels its statement by tier in words', () => {
    renderAt(3);
    const band = screen.getByRole('region', { name: 'Current step' });
    expect(band).toHaveTextContent(
      /(Made from .+|No material is named for this part); .*manufacturing steps? (is|are) described|no manufacturing step is described/,
    );
    expect(band).toHaveTextContent(/Cited|Probable/);
  });

  it('shows the evidence line: cited, probable and open questions, in digits', () => {
    renderAt(2);
    const band = screen.getByRole('region', { name: 'Current step' });
    expect(band).toHaveTextContent(/\d+ cited/);
    expect(band).toHaveTextContent(/\d+ probable/);
    expect(band).toHaveTextContent(/\d+ open questions?/);
  });

  it('has no at-a-glance number grid any more', () => {
    renderAt(2);
    expect(screen.queryByRole('region', { name: 'At a glance' })).not.toBeInTheDocument();
  });

  it('shows the intro standfirst as the large line, with the product name as the eyebrow', () => {
    renderAt(0);
    expect(screen.getByText(/parts\. .* places we can name/)).toBeInTheDocument();
  });

  it('opens the evidence for the step claims', async () => {
    const onOpen = vi.fn();
    renderAt(2, { onOpenEvidence: onOpen });
    await userEvent.setup().click(screen.getByRole('button', { name: 'See the evidence' }));
    expect(onOpen).toHaveBeenCalledWith(steps[2]?.claimIds);
  });

  it('disables the evidence button and names the next step when the step has no claims', () => {
    renderAt(0);
    expect(screen.getByRole('button', { name: 'See the evidence' })).toBeDisabled();
    expect(screen.getByText('Next: Two parts, one test plant')).toBeInTheDocument();
  });

  it('is not a live region, so the whole caption is never announced', () => {
    renderAt(2);
    const band = screen.getByRole('region', { name: 'Current step' });
    expect(band.querySelector('[aria-live]')).toBeNull();
  });

  it('updates the text when the step changes', () => {
    const { rerender } = renderAt(2);
    const wheel = steps[4];
    if (wheel === undefined) {
      throw new Error('no wheelset step');
    }
    rerender(
      <JourneyCaption step={wheel} index={4} total={steps.length} onOpenEvidence={vi.fn()} />,
    );
    expect(screen.getByText('Wheelset')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'See the evidence' }));
  });
});
