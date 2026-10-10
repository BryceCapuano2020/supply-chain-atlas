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
        at {state.index} {state.playing ? 'playing' : 'paused'}
      </p>
    </>
  );
}

describe('JourneyControls', () => {
  it('names the previous, play and next buttons', () => {
    renderControls();

    expect(screen.getByRole('button', { name: 'Previous' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play the journey' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeInTheDocument();
  });

  it('shows Pause while playing', () => {
    renderControls({ index: 0, playing: true });

    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Play the journey' })).not.toBeInTheDocument();
  });

  it('disables Previous on the first step and Next on the last', () => {
    const { unmount } = render(
      <JourneyControls steps={steps} state={{ index: 0, playing: false }} dispatch={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
    unmount();

    render(
      <JourneyControls steps={steps} state={{ index: last, playing: false }} dispatch={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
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
    const { dispatch, user } = renderControls({ index: 1, playing: false });

    await user.click(screen.getByRole('button', { name: 'Previous' }));
    await user.click(screen.getByRole('button', { name: 'Play the journey' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));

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

  it('toggles playback once with the space bar on the play button, which is the native activation', async () => {
    const { dispatch, user } = renderControls();

    screen.getByRole('button', { name: 'Play the journey' }).focus();
    await user.keyboard(' ');

    expect(dispatch.mock.calls).toEqual([[{ type: 'toggle' }]]);
  });

  it('leaves the space bar alone on Next, which keeps its own activation', async () => {
    const { dispatch, user } = renderControls();

    screen.getByRole('button', { name: 'Next' }).focus();
    await user.keyboard(' ');

    expect(dispatch.mock.calls).toEqual([[{ type: 'next' }]]);
  });

  it('moves through the steps with the real reducer, and Space pauses and plays', async () => {
    const user = userEvent.setup();
    render(<LiveControls initial={{ index: 0, playing: false }} />);

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('button', { name: 'Step 3: Frame' })).toHaveAttribute(
      'aria-current',
      'step',
    );

    screen.getByRole('button', { name: 'Play the journey' }).focus();
    await user.keyboard(' ');
    expect(screen.getByText('at 2 playing')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();

    await user.keyboard(' ');
    expect(screen.getByText('at 2 paused')).toBeInTheDocument();
  });
});
