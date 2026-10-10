import styles from './JourneyControls.module.css';

import type { JourneyStep } from './buildJourney';
import type { JourneyAction, JourneyState } from './reducer';

interface JourneyControlsProps {
  steps: readonly JourneyStep[];
  state: JourneyState;
  dispatch: (action: JourneyAction) => void;
  /** Id of the group, so a skip link can land on it. */
  id?: string;
}

/**
 * Previous, play or pause, Next, and one dot per step. Space and Enter are the browser's own
 * button activation, so Space only toggles play on the play button. Arrow keys are handled by the
 * stage, so they step from anywhere in the stage controls.
 */
export function JourneyControls({ steps, state, dispatch, id }: JourneyControlsProps) {
  const last = steps.length - 1;
  return (
    <div id={id} className={styles['controls']} role="group" aria-label="Journey" tabIndex={-1}>
      <div className={styles['transport']}>
        <button
          type="button"
          className={styles['button']}
          disabled={state.index <= 0}
          onClick={() => {
            dispatch({ type: 'prev' });
          }}
        >
          Previous
        </button>
        <button
          type="button"
          className={`${styles['button']} ${styles['primary']}`}
          onClick={() => {
            dispatch({ type: 'toggle' });
          }}
        >
          {state.playing ? 'Pause' : 'Play the journey'}
        </button>
        <button
          type="button"
          className={styles['button']}
          disabled={state.index >= last}
          onClick={() => {
            dispatch({ type: 'next' });
          }}
        >
          Next
        </button>
      </div>
      <ol className={styles['dots']} aria-label="Steps">
        {steps.map((step, index) => {
          const label = `Step ${index + 1}: ${step.title}`;
          return (
            <li key={step.id} className={styles['dotItem']}>
              <button
                type="button"
                className={styles['dot']}
                aria-label={label}
                title={label}
                aria-current={index === state.index ? 'step' : undefined}
                onClick={() => {
                  dispatch({ type: 'goto', index });
                }}
              >
                <span className={styles['dotMark']} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
