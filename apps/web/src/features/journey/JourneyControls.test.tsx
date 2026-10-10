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

function renderControls(state: JourneyState = { index: 0, playing: false }) {
  const dispatch = vi.fn();
  const user = userEvent.setup();
  render(<JourneyControls steps={steps} state={state} dispatch={dispatch} />);
  return { dispatch, user };
}

/** Wires the controls to the real reducer, so keyboard use is tested end to end. */
function LiveControls({ initial }: { initial: JourneyState }) {
  const [state, dispatch] = useReducer(journeyReducer(steps), initial);
  return (
    <>
      <JourneyControls steps={steps} state={state} dispatch={dispatch} />
      <p>
        at {state.index} {state.playing ? 'playing' : 'paused'}
      </p>
    </>
  );
}

describe('JourneyControls', () => {
  it('names the previous, play and next buttons', () => {
    renderControls();

    expect(screen.getByRole('button', { name: 'Previous step' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next step' })).toBeInTheDocument();
  });

  it('shows Pause while playing', () => {
    renderControls({ index: 0, playing: true });

    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Play' })).not.toBeInTheDocument();
  });

  it('gives each step a dot with a label that includes its title', () => {
    renderControls();
    const dots = within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('button');

    expect(dots).toHaveLength(steps.length);
    expect(screen.getByRole('button', { name: 'Step 1: Test Bike' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Step 3: Frame' })).toBeInTheDocument();
  });

  it('marks only the active dot with aria-current', () => {
    renderControls({ index: 2, playing: false });

    steps.forEach((step, index) => {
      const dot = screen.getByRole('button', { name: `Step ${index + 1}: ${step.title}` });
      if (index === 2) {
        expect(dot).toHaveAttribute('aria-current', 'step');
      } else {
        expect(dot).not.toHaveAttribute('aria-current');
      }
    });
  });

  it('dispatches the matching action for each transport button', async () => {
    const { dispatch, user } = renderControls();

    await user.click(screen.getByRole('button', { name: 'Previous step' }));
    await user.click(screen.getByRole('button', { name: 'Play' }));
    await user.click(screen.getByRole('button', { name: 'Next step' }));

    expect(dispatch.mock.calls).toEqual([
      [{ type: 'prev' }],
      [{ type: 'toggle' }],
      [{ type: 'next' }],
    ]);
  });

  it('jumps to a step when its dot is pressed', async () => {
    const { dispatch, user } = renderControls();

    await user.click(screen.getByRole('button', { name: 'Step 5: Wheelset' }));

    expect(dispatch).toHaveBeenCalledWith({ type: 'goto', index: 4 });
  });

  it('moves between steps with the arrow keys when focus is in the controls', async () => {
    const { dispatch, user } = renderControls();

    screen.getByRole('button', { name: 'Next step' }).focus();
    await user.keyboard('{ArrowLeft}');
    await user.keyboard('{ArrowRight}');

    expect(dispatch.mock.calls).toEqual([[{ type: 'prev' }], [{ type: 'next' }]]);
  });

  it('toggles playback once with the space bar, not also clicking the focused button', async () => {
    const { dispatch, user } = renderControls();

    screen.getByRole('button', { name: 'Next step' }).focus();
    await user.keyboard(' ');

    expect(dispatch.mock.calls).toEqual([[{ type: 'toggle' }]]);
  });

  it('ignores other keys', async () => {
    const { dispatch, user } = renderControls();

    screen.getByRole('button', { name: 'Next step' }).focus();
    await user.keyboard('a');

    expect(dispatch).not.toHaveBeenCalled();
  });

  it('moves through the steps from the keyboard with the real reducer', async () => {
    const user = userEvent.setup();
    render(<LiveControls initial={{ index: 0, playing: false }} />);

    screen.getByRole('button', { name: 'Step 1: Test Bike' }).focus();
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(screen.getByRole('button', { name: 'Step 3: Frame' })).toHaveAttribute(
      'aria-current',
      'step',
    );

    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('button', { name: 'Step 2: Frame, Wheelset' })).toHaveAttribute(
      'aria-current',
      'step',
    );

    await user.keyboard(' ');
    expect(screen.getByText('at 1 playing')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();

    await user.keyboard(' ');
    expect(screen.getByText('at 1 paused')).toBeInTheDocument();
  });
});
