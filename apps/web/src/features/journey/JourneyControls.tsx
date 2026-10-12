import { useId } from 'react';

import styles from './JourneyControls.module.css';
import {
  readerDestination,
  readerDestinationLabel,
  readerParts,
  readerPosition,
} from './readerNavigation';

import type { JourneyStep } from './buildJourney';
import type { JourneyAction, JourneyState } from './reducer';

interface JourneyControlsProps {
  steps: readonly JourneyStep[];
  state: JourneyState;
  dispatch: (action: JourneyAction) => void;
  id?: string;
}

export function beatOf(step: JourneyStep): string {
  return step.eyebrow.split(' · ').pop() ?? step.eyebrow;
}

/** A single reader-led navigator: choose a part, then its question. */
export function JourneyControls({ steps, state, dispatch, id }: JourneyControlsProps) {
  const pickerId = useId();
  const parts = readerParts(steps);
  const selected = steps[state.index];
  const currentPart =
    selected?.nodeId === null || selected === undefined
      ? null
      : (parts.find((part) => part.nodeId === selected.nodeId) ?? null);
  const position = readerPosition(steps, state.index);
  const previous = readerDestination(steps, state.index, -1);
  const next = readerDestination(steps, state.index, 1);
  const overviewIndex = steps.findIndex((step) => step.kind === 'overview');
  const materialStep =
    currentPart?.materialsIndex === null || currentPart?.materialsIndex === undefined
      ? null
      : steps[currentPart.materialsIndex];
  const materialsIndex = currentPart?.materialsIndex ?? null;
  const makerStep = currentPart === null ? null : steps[currentPart.makerIndex];

  return (
    <div
      id={id}
      className={styles['controls']}
      role="group"
      aria-label="Study navigation"
      tabIndex={-1}
    >
      <div className={styles['selectionRow']}>
        <label htmlFor={pickerId}>Part</label>
        <select
          id={pickerId}
          className={styles['partSelect']}
          aria-label="Choose a part"
          value={currentPart?.nodeId ?? ''}
          onChange={(event) => {
            const part = parts.find((item) => item.nodeId === event.target.value);
            if (part !== undefined) dispatch({ type: 'goto', index: part.makerIndex });
          }}
        >
          <option value="" disabled>
            Choose a part
          </option>
          {parts.map((part) => (
            <option key={part.nodeId} value={part.nodeId}>
              {part.label}
            </option>
          ))}
        </select>
        {position !== null && (
          <span className={styles['position']}>
            Part {position.part} of {position.total}
          </span>
        )}
      </div>

      {currentPart !== null && (
        <div className={styles['views']} role="group" aria-label={`${currentPart.label} questions`}>
          {makerStep !== undefined && makerStep !== null && (
            <button
              type="button"
              className={styles['viewButton']}
              aria-pressed={state.index === currentPart.makerIndex}
              onClick={() => {
                dispatch({ type: 'goto', index: currentPart.makerIndex });
              }}
            >
              Maker &amp; factory
            </button>
          )}
          {materialStep !== null && materialStep !== undefined && materialsIndex !== null && (
            <button
              type="button"
              className={styles['viewButton']}
              aria-pressed={state.index === currentPart.materialsIndex}
              onClick={() => {
                dispatch({ type: 'goto', index: materialsIndex });
              }}
            >
              Materials
            </button>
          )}
        </div>
      )}

      <div className={styles['transport']}>
        <button
          type="button"
          className={styles['button']}
          disabled={previous === null}
          aria-label={
            previous === null
              ? 'Previous finding'
              : `Previous: ${readerDestinationLabel(steps, previous)}`
          }
          onClick={() => {
            if (previous !== null) dispatch({ type: 'goto', index: previous });
          }}
        >
          {previous === null ? 'Previous' : `Previous: ${readerDestinationLabel(steps, previous)}`}
        </button>
        <button
          type="button"
          className={styles['button']}
          disabled={next === null}
          aria-label={
            next === null ? 'Next finding' : `Next: ${readerDestinationLabel(steps, next)}`
          }
          onClick={() => {
            if (next !== null) dispatch({ type: 'goto', index: next });
          }}
        >
          {next === null ? 'Next' : `Next: ${readerDestinationLabel(steps, next)}`}
        </button>
        {overviewIndex >= 0 && selected?.kind !== 'overview' && selected?.kind !== 'intro' && (
          <button
            type="button"
            className={styles['quietButton']}
            onClick={() => {
              dispatch({ type: 'goto', index: overviewIndex });
            }}
          >
            Build overview
          </button>
        )}
      </div>
    </div>
  );
}
