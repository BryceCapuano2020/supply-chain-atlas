import type { KeyboardEvent } from 'react';
import type { JourneyStep } from './buildJourney';
import type { JourneyAction, JourneyState } from './reducer';
import styles from './JourneyControls.module.css';

interface JourneyControlsProps {
  steps: readonly JourneyStep[];
  state: JourneyState;
  dispatch: (action: JourneyAction) => void;
}

export function JourneyControls({ steps, state, dispatch }: JourneyControlsProps) {
  // Every focusable control is a button inside this group, so the key handling lives on them.
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        dispatch({ type: 'prev' });
        break;
      case 'ArrowRight':
        event.preventDefault();
        dispatch({ type: 'next' });
        break;
      case ' ':
        // Stops a focused button from also firing its own click on the space bar.
        event.preventDefault();
        dispatch({ type: 'toggle' });
        break;
    }
  };

  return (
    <div className={styles.controls} role="group" aria-label="Journey">
      <div className={styles.transport}>
        <button
          type="button"
          className={styles.button}
          aria-label="Previous step"
          onKeyDown={onKeyDown}
          onClick={() => dispatch({ type: 'prev' })}
        >
          Previous
        </button>
        <button
          type="button"
          className={styles.button}
          aria-label={state.playing ? 'Pause' : 'Play'}
          onKeyDown={onKeyDown}
          onClick={() => dispatch({ type: 'toggle' })}
        >
          {state.playing ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          className={styles.button}
          aria-label="Next step"
          onKeyDown={onKeyDown}
          onClick={() => dispatch({ type: 'next' })}
        >
          Next
        </button>
      </div>
      <ol className={styles.dots} aria-label="Steps">
        {steps.map((step, index) => {
          const label = `Step ${index + 1}: ${step.title}`;
          return (
            <li key={step.id}>
              <button
                type="button"
                className={styles.dot}
                aria-label={label}
                title={label}
                aria-current={index === state.index ? 'step' : undefined}
                onKeyDown={onKeyDown}
                onClick={() => dispatch({ type: 'goto', index })}
              />
            </li>
          );
        })}
      </ol>
    </div>
  );
}
