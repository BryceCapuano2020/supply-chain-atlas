import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { testBikeBundle } from '../../test/fixtures/bundle';
import { buildJourney } from './buildJourney';
import type { JourneyStep } from './buildJourney';
import { glanceFor } from './glance';
import { JourneyCaption } from './JourneyCaption';

const steps = buildJourney(testBikeBundle);

function stepAt(id: string): JourneyStep {
  const step = steps.find((item) => item.id === id);
  if (step === undefined) {
    throw new Error(`no step ${id}`);
  }
  return step;
}

function renderCaption(step: JourneyStep, index = 2, onOpenEvidence = vi.fn()) {
  const view = render(
    <JourneyCaption
      step={step}
      index={index}
      total={steps.length}
      glance={glanceFor(testBikeBundle, step)}
      onOpenEvidence={onOpenEvidence}
    />,
  );
  return { ...view, onOpenEvidence };
}

describe('JourneyCaption', () => {
  it('shows the counter, eyebrow, serif title and every complete caption line', () => {
    renderCaption(stepAt('part-frame'), 2);

    expect(screen.getByText('03 / 06')).toBeInTheDocument();
    expect(screen.getByText('Part 1 of 2')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Frame' })).toBeInTheDocument();
    for (const line of stepAt('part-frame').lines) {
      expect(screen.getByText(line.text, { exact: false })).toBeInTheDocument();
    }
  });

  it('never shows an ellipsis in the caption', () => {
    for (const step of steps) {
      const { container, unmount } = render(
        <JourneyCaption step={step} index={0} total={steps.length} onOpenEvidence={vi.fn()} />,
      );
      expect(container.textContent ?? '').not.toMatch(/…|\.\.\./);
      unmount();
    }
  });

  it('pads single digit counters and the total', () => {
    renderCaption(stepAt('intro'), 0);

    expect(screen.getByText('01 / 06')).toBeInTheDocument();
  });

  it('labels a probable line in words', () => {
    renderCaption(stepAt('part-wheelset'));

    expect(screen.getByText('Probable')).toBeInTheDocument();
  });

  it('shows the evidence mix as counts of cited and probable claims', () => {
    renderCaption(stepAt('part-frame'));
    const glance = glanceFor(testBikeBundle, stepAt('part-frame'));

    expect(screen.getByText(`${glance.cited} cited`)).toBeInTheDocument();
    expect(screen.getByText(`${glance.probable} probable`)).toBeInTheDocument();
  });

  it('shows the at-a-glance numbers for the step', () => {
    renderCaption(stepAt('part-frame'));
    const glance = glanceFor(testBikeBundle, stepAt('part-frame'));
    const block = screen.getByRole('region', { name: 'At a glance' });

    expect(block).toHaveTextContent(String(glance.makers));
    expect(block).toHaveTextContent('Candidate sites');
    expect(block).toHaveTextContent('Open questions');
  });

  it('opens the evidence for the step claims', async () => {
    const user = userEvent.setup();
    const { onOpenEvidence } = renderCaption(stepAt('part-frame'));

    await user.click(screen.getByRole('button', { name: 'See the evidence' }));

    expect(onOpenEvidence).toHaveBeenCalledWith(stepAt('part-frame').claimIds);
  });

  it('opens the evidence from the keyboard', async () => {
    const user = userEvent.setup();
    const { onOpenEvidence } = renderCaption(stepAt('part-frame'));

    screen.getByRole('button', { name: 'See the evidence' }).focus();
    await user.keyboard('{Enter}');

    expect(onOpenEvidence).toHaveBeenCalledTimes(1);
  });

  it('disables the evidence button with an explanation when the step has no claims', () => {
    renderCaption(stepAt('intro'), 0);
    const button = screen.getByRole('button', { name: 'See the evidence' });

    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('No claims to show.');
  });

  it('does not offer the explanation when the evidence button works', () => {
    renderCaption(stepAt('part-frame'));
    const button = screen.getByRole('button', { name: 'See the evidence' });

    expect(button).toBeEnabled();
    expect(button).not.toHaveAccessibleDescription();
  });

  it('announces text changes politely', () => {
    renderCaption(stepAt('part-frame'));

    const region = screen.getByRole('heading', { name: 'Frame' }).closest('[aria-live]');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toHaveTextContent('Part 1 of 2');
  });

  it('updates the text when the step changes', () => {
    const { rerender, onOpenEvidence } = renderCaption(stepAt('intro'), 0);

    rerender(
      <JourneyCaption
        step={stepAt('materials-frame')}
        index={3}
        total={steps.length}
        onOpenEvidence={onOpenEvidence}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Frame' })).toBeInTheDocument();
    expect(screen.getByText('04 / 06')).toBeInTheDocument();
    expect(screen.getByText('Probable')).toBeInTheDocument();
  });
});
