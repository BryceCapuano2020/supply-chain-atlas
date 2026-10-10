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
    // The title is a paragraph: the page keeps one h1 and the chapter owns the h2.
    expect(screen.queryByRole('heading', { name: 'Frame' })).not.toBeInTheDocument();
    expect(screen.getByText('Frame')).toBeInTheDocument();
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

  it('labels each statement with its own tier, not the step as a whole', () => {
    renderCaption(stepAt('part-frame'));

    expect(screen.getAllByText('Cited').length).toBeGreaterThan(0);
    expect(screen.queryByText('Probable')).not.toBeInTheDocument();
  });

  it('counts the statements as statements, by tier, when there are any', () => {
    renderCaption(stepAt('part-frame'));
    const glance = glanceFor(testBikeBundle, stepAt('part-frame'));

    expect(screen.getByText(new RegExp(`${glance.cited} cited statement`))).toBeInTheDocument();
  });

  it('keeps the at-a-glance row to four number pairs and one line: the statement mix', () => {
    renderCaption(stepAt('part-frame'));
    const block = screen.getByRole('region', { name: 'At a glance' });

    expect(block.querySelectorAll('dd')).toHaveLength(4);
    expect(block.querySelectorAll('p')).toHaveLength(2);
    expect(screen.queryByText(/Farthest candidate site:/)).not.toBeInTheDocument();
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

  it('disables the evidence button and names the next step when the step has no statements', () => {
    render(
      <JourneyCaption
        step={stepAt('intro')}
        index={0}
        total={steps.length}
        nextTitle="Exploded view"
        onOpenEvidence={vi.fn()}
      />,
    );
    const button = screen.getByRole('button', { name: 'See the evidence' });

    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Next: Exploded view');
    expect(screen.queryByText(/No claims to show/)).not.toBeInTheDocument();
  });

  it('does not offer the explanation when the evidence button works', () => {
    renderCaption(stepAt('part-frame'));
    const button = screen.getByRole('button', { name: 'See the evidence' });

    expect(button).toBeEnabled();
    expect(button).not.toHaveAccessibleDescription();
  });

  it('is not a live region, so the whole caption is never announced', () => {
    const { container } = renderCaption(stepAt('part-frame'));

    expect(container.querySelector('[aria-live]')).toBeNull();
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

    expect(screen.getByText('Frame')).toBeInTheDocument();
    expect(screen.getByText('04 / 06')).toBeInTheDocument();
    expect(screen.getByText('Probable')).toBeInTheDocument();
  });
});
