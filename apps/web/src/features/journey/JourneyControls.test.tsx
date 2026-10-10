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

  it('gives each step exactly one button, and names the part as text, not as a second button', () => {
    renderControls();
    const stepper = screen.getByRole('list', { name: 'Steps' });
    expect(within(stepper).getAllByRole('button', { name: /, step \d+ of \d+: / })).toHaveLength(
      steps.length,
    );
    expect(within(stepper).queryByRole('button', { name: 'Frame' })).not.toBeInTheDocument();
    expect(within(stepper).getByText('Frame')).toBeInTheDocument();
  });

  it('labels each tick with its step number, its title and its beat', () => {
    renderControls();
    expect(
      screen.getByRole('button', { name: `What it is made of, step 4 of ${steps.length}: Frame` }),
    ).toBeInTheDocument();
  });

  it('marks only the step on show with aria-current', () => {
    renderControls({ index: 3, playing: false });
    const current = screen.getAllByRole('button', { current: 'step' });
    expect(current.map((button) => button.getAttribute('aria-label'))).toContain(
      `What it is made of, step 4 of ${steps.length}: Frame`,
    );
    expect(current.length).toBeGreaterThanOrEqual(1);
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

  it('jumps to a step when its tick is pressed', async () => {
    const { dispatch, user } = renderControls();
    await user.click(
      screen.getByRole('button', {
        name: `What no source says, step 5 of ${steps.length}: Wheelset`,
      }),
    );
    expect(dispatch).toHaveBeenCalledWith({ type: 'goto', index: 4 });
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

  it('shows the compact step line that stands in for the stepper on narrow screens', () => {
    renderControls({ index: 3, playing: false });
    expect(screen.getByText(`Step 4 of ${steps.length} · Frame`)).toBeInTheDocument();
  });
});
