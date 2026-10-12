import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useReducer } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';

import { buildJourney } from './buildJourney';
import { JourneyControls } from './JourneyControls';
import { readerDestination, readerDestinationLabel, readerParts } from './readerNavigation';
import { journeyReducer } from './reducer';

import type { JourneyState } from './reducer';

const steps = buildJourney(testBikeBundle);
const parts = readerParts(steps);
const frame = parts[0];
if (frame === undefined) throw new Error('No first reader part');
const nextPart = parts[1];
if (nextPart === undefined) throw new Error('No second reader part');
// Capture the narrowed value outside a default-parameter closure; TypeScript does not retain
// control-flow narrowing for the mutable module binding in that closure.
const firstMakerIndex = frame.makerIndex;

function renderControls(state: JourneyState = { index: firstMakerIndex }) {
  const dispatch = vi.fn();
  const user = userEvent.setup();
  render(<JourneyControls steps={steps} state={state} dispatch={dispatch} />);
  return { dispatch, user };
}

function LiveControls({ initial }: { initial: JourneyState }) {
  const [state, dispatch] = useReducer(journeyReducer(steps), initial);
  return (
    <>
      <JourneyControls steps={steps} state={state} dispatch={dispatch} />
      <p>index {state.index}</p>
    </>
  );
}

describe('JourneyControls', () => {
  it('offers one part selector and no playback controls', () => {
    renderControls();
    expect(screen.getByRole('combobox', { name: 'Choose a part' })).toHaveValue(frame.nodeId);
    expect(screen.queryByRole('button', { name: 'Play' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Study navigation' })).toHaveTextContent(
      `Part 1 of ${parts.length}`,
    );
  });

  it('offers Maker & factory and Materials for the selected part', () => {
    renderControls();
    const group = screen.getByRole('group', { name: `${frame.label} questions` });
    expect(within(group).getByRole('button', { name: 'Maker & factory' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(group).getByRole('button', { name: 'Materials' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('labels the next action with its destination and skips the explode stop', () => {
    const target = readerDestination(steps, 0, 1);
    expect(target).toBe(frame.makerIndex);
    expect(readerDestinationLabel(steps, target)).toBe(frame.label);
    renderControls({ index: 0 });
    expect(screen.getByRole('button', { name: `Next: ${frame.label}` })).toBeEnabled();
  });

  it('navigates between questions and then to the next part', async () => {
    const { dispatch, user } = renderControls({ index: frame.makerIndex });
    await user.click(screen.getByRole('button', { name: `Next: Materials for ${frame.label}` }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'goto', index: frame.materialsIndex });
  });

  it('selects a part directly and preserves the overview route', async () => {
    const { dispatch, user } = renderControls({ index: frame.makerIndex });
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Choose a part' }),
      nextPart.nodeId,
    );
    await user.click(screen.getByRole('button', { name: 'Build overview' }));
    expect(dispatch.mock.calls.map((call: unknown[]) => call[0])).toEqual([
      { type: 'goto', index: nextPart.makerIndex },
      { type: 'goto', index: steps.findIndex((step) => step.kind === 'overview') },
    ]);
  });

  it('does not offer the redundant Build overview action on the opening orientation', () => {
    renderControls({ index: 0 });
    expect(screen.queryByRole('button', { name: 'Build overview' })).not.toBeInTheDocument();
  });

  it('does not expose skipped orientation steps as mandatory Previous/Next stops', () => {
    const first = frame.makerIndex;
    renderControls({ index: first });
    expect(screen.getByRole('button', { name: 'Previous finding' })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: `Next: Materials for ${frame.label}` }),
    ).toBeInTheDocument();
  });

  it('moves only after a deliberate navigation click', async () => {
    const user = userEvent.setup();
    render(<LiveControls initial={{ index: 0 }} />);
    await user.click(screen.getByRole('button', { name: `Next: ${frame.label}` }));
    expect(screen.getByText(`index ${frame.makerIndex}`)).toBeInTheDocument();
  });
});
