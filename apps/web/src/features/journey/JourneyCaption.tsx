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

/** The caption is a fixed-height band, so it shows the first statements. The evidence drawer has all of them. */
const MAX_CAPTION_STATEMENTS = 2;

const TIER_LABEL: Record<Tier, string> = {
  cited: 'Cited',
  probable: 'Probable: typical for the industry, not confirmed for this product',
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
        <p className={styles.meta}>
          <span className={styles.counter}>
            {pad(index + 1)} / {pad(total)}
          </span>
          <span className={styles.eyebrow}>{step.eyebrow}</span>
          {step.tier === null ? null : (
            <span className={styles.tier}>
              <span
                className={step.tier === 'probable' ? styles.swatchProbable : styles.swatchCited}
                aria-hidden="true"
              />
              {TIER_LABEL[step.tier]}
            </span>
          )}
        </p>
        <h2 id={titleId} className={styles.title}>
          {step.title}
        </h2>
        {step.body.slice(0, MAX_CAPTION_STATEMENTS).map((paragraph, position) => (
          <p key={position} className={styles.body}>
            {paragraph}
          </p>
        ))}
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
