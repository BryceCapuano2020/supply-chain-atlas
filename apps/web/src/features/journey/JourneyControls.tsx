import { useMemo } from 'react';

import styles from './JourneyControls.module.css';
import { partSegmentCount, segmentOf, segmentWeight, stepSegments } from './segments';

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
export function beatOf(step: JourneyStep): string {
  return step.eyebrow.split(' · ').pop() ?? step.eyebrow;
}

/** Past this many traced parts the stepper truncates its names, with the full name in the title. */
export const STEPPER_TRUNCATE_PARTS = 6;

/**
 * Previous, play or pause, Next, and the labelled stepper. Each traced part is one segment, named by its
 * part; its two beats are ticks under the name, one button each. Only the active segment names its beats,
 * so the row stays one line. Segment widths share the row in proportion to what each needs (segmentWeight),
 * so the row always fits its container. Names truncate, with the full name in the title, only past
 * STEPPER_TRUNCATE_PARTS parts or in a container under 900 px (the stylesheet). Space and Enter are the
 * browser's own button activation, so Space only toggles play on the play button. Arrow keys are handled by
 * the stage. Under 720 px the stepper gives way to a "Step 4 of 10 · Name" line.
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
  const truncate = partSegmentCount(segments) > STEPPER_TRUNCATE_PARTS;
  return (
    <>
      {part !== 'stepper' && (
        <div id={id} className={styles['controls']} role="group" aria-label="Journey" tabIndex={-1}>
          <div className={styles['transport']}>
            <button
              type="button"
              className={styles['button']}
              aria-label="Previous step"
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
              {state.playing ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              className={styles['button']}
              aria-label="Next step"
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
              const names = segment.steps.flatMap((index) => {
                const step = steps[index];
                return step === undefined ? [] : [beatOf(step)];
              });
              // Only the active part names its beats: a segment with one step has no beat to add to its label.
              const shown = active && names.length > 1 ? names : null;
              return (
                <li
                  key={segment.key}
                  className={styles['segment']}
                  data-active={active ? '' : undefined}
                  style={{ flexGrow: segmentWeight(segment.label, shown) }}
                >
                  <span className={styles['segmentName']} title={segment.label}>
                    {segment.label}
                  </span>
                  <ol className={styles['ticks']} aria-label={`${segment.label}: steps`}>
                    {segment.steps.map((index) => {
                      const step = steps[index];
                      if (step === undefined) {
                        return null;
                      }
                      // One button per step. Its name starts with the visible beat, then the step's place
                      // and full name, so a screen reader hears "Who makes it, step 3 of 11: Frame" once.
                      const beat = beatOf(step);
                      const named = shown !== null;
                      return (
                        <li key={step.id} className={styles['tickItem']}>
                          <button
                            type="button"
                            className={styles['tick']}
                            aria-label={`${beat}, step ${index + 1} of ${steps.length}: ${step.title}`}
                            aria-current={index === state.index ? 'step' : undefined}
                            onClick={() => {
                              dispatch({ type: 'goto', index });
                            }}
                          >
                            {named ? beat : null}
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
