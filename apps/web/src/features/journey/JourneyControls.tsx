import { useId, useMemo } from 'react';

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
export function beatOf(step: JourneyStep): string {
  return step.eyebrow.split(' · ').pop() ?? step.eyebrow;
}

/**
 * Previous, Play/Pause, Next, and direct part navigation. Part names are controls themselves; the current
 * part exposes a compact Maker/Materials switch. Narrow screens use a labelled select for part choice.
 */
export function JourneyControls({
  steps,
  state,
  dispatch,
  id,
  part = 'both',
}: JourneyControlsProps) {
  const last = steps.length - 1;
  const pickerId = useId();
  const segments = useMemo(() => stepSegments(steps), [steps]);
  const current = segmentOf(segments, state.index);
  const activeSegment = segments[current];
  const parts = segments.filter((segment) => segment.key.startsWith('part-'));
  const beatSteps = activeSegment?.key.startsWith('part-') ? activeSegment.steps : [];
  const goToPart = (key: string) => {
    const target = parts.find((segment) => segment.key === key)?.steps[0];
    if (target !== undefined) {
      dispatch({ type: 'goto', index: target });
    }
  };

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
          <ol className={styles['stepper']} aria-label="Steps">
            {segments.map((segment, position) => {
              const active = position === current;
              const firstStep = segment.steps[0];
              if (firstStep === undefined) {
                return null;
              }
              return (
                <li
                  key={segment.key}
                  className={styles['segment']}
                  data-active={active ? '' : undefined}
                >
                  <button
                    type="button"
                    className={styles['segmentName']}
                    title={segment.label}
                    aria-current={active ? 'step' : undefined}
                    onClick={() => {
                      dispatch({ type: 'goto', index: firstStep });
                    }}
                  >
                    {segment.label}
                  </button>
                </li>
              );
            })}
          </ol>

          <div className={styles['mobilePicker']}>
            <label className="sr-only" htmlFor={pickerId}>
              Choose a part
            </label>
            <select
              id={pickerId}
              className={styles['partSelect']}
              aria-label="Choose a part"
              value={activeSegment?.key.startsWith('part-') ? activeSegment.key : ''}
              onChange={(event) => {
                goToPart(event.target.value);
              }}
            >
              <option value="">Choose a part</option>
              {parts.map((segment) => (
                <option key={segment.key} value={segment.key}>
                  {segment.label}
                </option>
              ))}
            </select>
          </div>

          {beatSteps.length > 0 && (
            <div
              className={styles['beats']}
              role="group"
              aria-label={`${activeSegment?.label}: view`}
            >
              {beatSteps.map((index) => {
                const step = steps[index];
                if (step === undefined) {
                  return null;
                }
                const sourceLabel = beatOf(step).toLowerCase();
                const label = sourceLabel.includes('made')
                  ? 'Materials'
                  : sourceLabel.includes('make')
                    ? 'Maker'
                    : beatOf(step);
                return (
                  <button
                    key={step.id}
                    type="button"
                    className={styles['beat']}
                    aria-pressed={index === state.index}
                    onClick={() => {
                      dispatch({ type: 'goto', index });
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </>
  );
}
