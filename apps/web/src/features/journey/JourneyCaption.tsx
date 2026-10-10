import { useId, type ReactNode } from 'react';
import type { JourneyStep } from './buildJourney';
import type { StepGlance } from './glance';
import styles from './JourneyCaption.module.css';

interface JourneyCaptionProps {
  step: JourneyStep;
  /** Zero-based position of the step. */
  index: number;
  total: number;
  /** Counts for the at-a-glance block. Omit to leave the block out. */
  glance?: StepGlance | undefined;
  /** Legend and controls, shown in the right-hand column under the evidence button. */
  controls?: ReactNode;
  onOpenEvidence: (claimIds: string[]) => void;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

const GLANCE_LABELS: readonly {
  key: keyof Omit<StepGlance, 'cited' | 'probable'>;
  label: string;
}[] = [
  { key: 'makers', label: 'Makers' },
  { key: 'sites', label: 'Candidate sites' },
  { key: 'materials', label: 'Materials' },
  { key: 'openQuestions', label: 'Open questions' },
];

function AtAGlance({ glance }: { glance: StepGlance }): JSX.Element {
  return (
    <section className={styles.glance} aria-label="At a glance">
      <p className={styles.kicker}>At a glance</p>
      <dl className={styles.figures}>
        {GLANCE_LABELS.map((item) => (
          <div key={item.key} className={styles.figure}>
            <dt className={styles.figureLabel}>{item.label}</dt>
            <dd className={styles.figureValue}>{glance[item.key]}</dd>
          </div>
        ))}
      </dl>
      <p className={styles.mix}>
        <span>{glance.cited} cited</span>
        <span aria-hidden="true"> · </span>
        <span>{glance.probable} probable</span>
      </p>
    </section>
  );
}

/**
 * The caption band under the stage. Three columns with a fixed height, so nothing moves between
 * steps: the step's title and complete statements, the at-a-glance counts, and the evidence
 * button with the legend and controls.
 */
export function JourneyCaption({
  step,
  index,
  total,
  glance,
  controls,
  onOpenEvidence,
}: JourneyCaptionProps) {
  const titleId = useId();
  const noteId = useId();
  const hasClaims = step.claimIds.length > 0;

  return (
    <section className={styles.band} aria-labelledby={titleId}>
      <div className={styles.text} aria-live="polite">
        <p className={styles.meta}>
          <span className={styles.counter}>
            {pad(index + 1)} / {pad(total)}
          </span>
          <span className={styles.eyebrow}>{step.eyebrow}</span>
        </p>
        <h2 id={titleId} className={styles.title}>
          {step.title}
        </h2>
        <div className={styles.lines}>
          {step.lines.map((line, position) => (
            <p key={position} className={styles.line}>
              {line.tier === 'probable' && <span className={styles.probableTag}>Probable</span>}
              {line.text}
            </p>
          ))}
        </div>
      </div>

      {glance === undefined ? <div /> : <AtAGlance glance={glance} />}

      <div className={styles.side}>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.evidence}
            disabled={!hasClaims}
            aria-describedby={hasClaims ? undefined : noteId}
            onClick={() => onOpenEvidence(step.claimIds)}
          >
            See the evidence
          </button>
          {hasClaims ? null : (
            <p id={noteId} className={styles.note}>
              No claims to show.
            </p>
          )}
        </div>
        {controls}
      </div>
    </section>
  );
}
