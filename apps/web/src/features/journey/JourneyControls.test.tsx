import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useReducer } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';

import { buildJourney } from './buildJourney';
import { JourneyControls } from './JourneyControls';
import { journeyReducer } from './reducer';

import type { JourneyState } from './reducer';

const steps = buildJourney(testBikeBundle);
const last = steps.length - 1;

function renderControls(state: JourneyState = { index: 0, playing: false }) {
  const dispatch = vi.fn();
  const user = userEvent.setup();
  render(<JourneyControls steps={steps} state={state} dispatch={dispatch} />);
  return { dispatch, user };
}

/** Wires the controls to the real reducer, so the buttons are tested end to end. */
function LiveControls({ initial }: { initial: JourneyState }) {
  const [state, dispatch] = useReducer(journeyReducer(steps), initial);
  return (
    <>
      <JourneyControls steps={steps} state={state} dispatch={dispatch} />
      <p>
        index {state.index} {state.playing ? 'playing' : 'paused'}
      </p>
    </>
  );
}

describe('JourneyControls', () => {
  it('names the previous, play and next buttons', () => {
    renderControls();
    expect(screen.getByRole('button', { name: 'Previous step' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Play' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Next step' })).toBeEnabled();
  });

  it('shows Pause while playing', () => {
    renderControls({ index: 1, playing: true });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
  });

  it('makes each segment name a direct navigation button', () => {
    renderControls();
    const stepper = screen.getByRole('list', { name: 'Steps' });
    expect(within(stepper).getAllByRole('button').length).toBeGreaterThan(1);
    expect(within(stepper).getByRole('button', { name: 'Frame' })).toBeInTheDocument();
  });

  it('shows Maker and Materials as the active part switch', () => {
    renderControls({ index: 2, playing: false });
    const view = screen.getByRole('group', { name: 'Frame: view' });
    expect(within(view).getByRole('button', { name: 'Maker' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(view).getByRole('button', { name: 'Materials' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('marks the selected part and active beat', () => {
    renderControls({ index: 3, playing: false });
    expect(screen.getByRole('button', { name: 'Frame' })).toHaveAttribute('aria-current', 'step');
    expect(
      screen.getByRole('group', { name: 'Frame: view' }).querySelector('[aria-pressed="true"]'),
    ).toHaveTextContent('Materials');
  });

  it('dispatches the matching action for each transport button', async () => {
    const { dispatch, user } = renderControls({ index: 2, playing: false });
    await user.click(screen.getByRole('button', { name: 'Previous step' }));
    await user.click(screen.getByRole('button', { name: 'Play' }));
    await user.click(screen.getByRole('button', { name: 'Next step' }));
    expect(dispatch.mock.calls.map((call: unknown[]) => call[0])).toEqual([
      { type: 'prev' },
      { type: 'toggle' },
      { type: 'next' },
    ]);
  });

  it('jumps to the start of a part when its name is pressed', async () => {
    const { dispatch, user } = renderControls();
    await user.click(screen.getByRole('button', { name: 'Wheelset' }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'goto', index: 4 });
  });

  it('jumps between Maker and Materials for the active part', async () => {
    const { dispatch, user } = renderControls({ index: 2, playing: false });
    await user.click(screen.getByRole('button', { name: 'Materials' }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'goto', index: 3 });
  });

  it('toggles playback once with the space bar on the play button, which is the native activation', async () => {
    const { dispatch, user } = renderControls();
    screen.getByRole('button', { name: 'Play' }).focus();
    await user.keyboard(' ');
    expect(dispatch.mock.calls.map((call: unknown[]) => call[0])).toEqual([{ type: 'toggle' }]);
  });

  it('moves through the steps with the real reducer, and Space pauses and plays', async () => {
    const user = userEvent.setup();
    render(<LiveControls initial={{ index: 0, playing: false }} />);
    await user.click(screen.getByRole('button', { name: 'Next step' }));
    expect(screen.getByText(/index 1 paused/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Play' }));
    expect(screen.getByText(/index 1 playing/)).toBeInTheDocument();
    screen.getByRole('button', { name: 'Pause' }).focus();
    await user.keyboard(' ');
    expect(screen.getByText(/index 1 paused/)).toBeInTheDocument();
    expect(last).toBeGreaterThan(0);
  });

  it('offers a Choose part control for narrow screens', () => {
    renderControls({ index: 3, playing: false });
    const picker = screen.getByRole('combobox', { name: 'Choose a part' });
    expect(picker).toHaveValue('part-frame');
  });

  it('jumps to the selected part from the phone picker', async () => {
    const { dispatch, user } = renderControls();
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Choose a part' }),
      'part-wheelset',
    );
    expect(dispatch).toHaveBeenCalledWith({ type: 'goto', index: 4 });
  });
});
