import { useMemo } from 'react';

import styles from './JourneyControls.module.css';
import { segmentOf, stepSegments } from './segments';

import type { JourneyStep } from './buildJourney';
import type { JourneyAction, JourneyState } from './reducer';

interface JourneyControlsProps {
  steps: readonly JourneyStep[];
  state: JourneyState;
  dispatch: (action: JourneyAction) => void;
  /** Id of the transport group, so a skip link can land on it. */
  id?: string;
  /** Which part to draw: the transport buttons, the stepper row, or both (the default). */
  part?: 'transport' | 'stepper' | 'both';
}

/** The beat a step is in words: "Who makes it", "What it is made of", or the single step's own eyebrow. */
function beatOf(step: JourneyStep): string {
  return step.eyebrow.split(' · ').pop() ?? step.eyebrow;
}

/** Past this many traced parts the stepper's names truncate, so the row keeps to one line. */
export const STEPPER_TRUNCATE_PARTS = 6;

/**
 * Previous, play or pause, Next, and the labelled stepper: one segment per traced part, named, with
 * its two beats as ticks inside it. A segment takes room in proportion to its name and its ticks, so
 * the part's full name shows; names truncate only past STEPPER_TRUNCATE_PARTS parts, or on a narrow
 * screen, and then the title holds the full name. The active segment has an accent rule across its
 * top and an ink name. Space and Enter are the browser's own button activation, so Space only toggles
 * play on the play button. Arrow keys are handled by the stage. On a narrow screen the stepper gives
 * way to a "Step 4 of 10 · Name" line.
 */
export function JourneyControls({
  steps,
  state,
  dispatch,
  id,
  part = 'both',
}: JourneyControlsProps) {
  const last = steps.length - 1;
  const segments = useMemo(() => stepSegments(steps), [steps]);
  const current = segmentOf(segments, state.index);
  const currentStep = steps[state.index];
  const truncate = segments.length > STEPPER_TRUNCATE_PARTS;
  return (
    <>
      {part !== 'stepper' && (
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
        </div>
      )}

      {part !== 'transport' && (
        <div className={styles['stepperRow']}>
          <ol
            className={styles['stepper']}
            aria-label="Steps"
            data-truncate={truncate ? '' : undefined}
          >
            {segments.map((segment, position) => {
              const active = position === current;
              const label = segment.label;
              const weight = Math.max(label.length * 6.6, segment.steps.length * 24);
              return (
                <li
                  key={segment.key}
                  className={styles['segment']}
                  data-active={active ? '' : undefined}
                  data-fixed={
                    segment.key === 'intro' || segment.key === 'overview' ? '' : undefined
                  }
                  style={{ flexGrow: weight }}
                >
                  <button
                    type="button"
                    className={styles['segmentName']}
                    title={label}
                    aria-current={active ? 'step' : undefined}
                    onClick={() => {
                      dispatch({ type: 'goto', index: segment.steps[0] ?? 0 });
                    }}
                  >
                    {label}
                  </button>
                  <ol className={styles['ticks']} aria-label={`${label}, beats`}>
                    {segment.steps.map((index) => {
                      const step = steps[index];
                      if (step === undefined) {
                        return null;
                      }
                      const tickLabel = `Step ${index + 1}: ${step.title}, ${beatOf(step)}`;
                      return (
                        <li key={step.id} className={styles['tickItem']}>
                          <button
                            type="button"
                            className={styles['tick']}
                            aria-label={tickLabel}
                            title={tickLabel}
                            aria-current={index === state.index ? 'step' : undefined}
                            onClick={() => {
                              dispatch({ type: 'goto', index });
                            }}
                          >
                            <span className={styles['tickMark']} aria-hidden="true" />
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </li>
              );
            })}
          </ol>

          {currentStep !== undefined && (
            <p className={styles['compact']}>
              Step {state.index + 1} of {steps.length} · {currentStep.title}
            </p>
          )}
        </div>
      )}
    </>
  );
}
