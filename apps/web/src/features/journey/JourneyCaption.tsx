import { useId } from 'react';
import type { Tier } from '../../contract/types';
import type { JourneyStep } from './buildJourney';
import styles from './JourneyCaption.module.css';

interface JourneyCaptionProps {
  step: JourneyStep;
  /** Zero-based position of the step. */
  index: number;
  total: number;
  onOpenEvidence: (claimIds: string[]) => void;
}

const TIER_LABEL: Record<Tier, string> = {
  cited: 'Cited',
  probable: 'Probable: typical for the industry, not confirmed for this bike',
};

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function JourneyCaption({ step, index, total, onOpenEvidence }: JourneyCaptionProps) {
  const titleId = useId();
  const noteId = useId();
  const hasClaims = step.claimIds.length > 0;

  return (
    <section className={styles.caption} aria-labelledby={titleId}>
      <div className={styles.text} aria-live="polite">
        <p className={styles.counter}>
          {pad(index + 1)} / {pad(total)}
        </p>
        <p className={styles.eyebrow}>{step.eyebrow}</p>
        <h2 id={titleId} className={styles.title}>
          {step.title}
        </h2>
        {step.body.map((paragraph, position) => (
          <p key={position} className={styles.body}>
            {paragraph}
          </p>
        ))}
        {step.tier === null ? null : (
          <p className={styles.tier}>
            <span
              className={step.tier === 'probable' ? styles.swatchProbable : styles.swatchCited}
              aria-hidden="true"
            />
            {TIER_LABEL[step.tier]}
          </p>
        )}
      </div>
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
            This step has no claims to show.
          </p>
        )}
      </div>
    </section>
  );
}
