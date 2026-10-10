import { useId, type ReactNode } from 'react';
import { STATUS_LABEL, TIER_LABEL } from '../evidence/labels';
import type { JourneyStep } from './buildJourney';
import type { StepGlance } from './glance';
import { formatKm } from './places';
import type { CaptionLine } from './statements';
import styles from './JourneyCaption.module.css';

interface JourneyCaptionProps {
  step: JourneyStep;
  /** Zero-based position of the step. */
  index: number;
  total: number;
  /** Counts for the at-a-glance block. Omit to leave the block out. */
  glance?: StepGlance | undefined;
  /** Title of the step after this one, named when this step has no statements to show. */
  nextTitle?: string | undefined;
  /** Legend and controls, shown in the right-hand column under the evidence button. */
  controls?: ReactNode;
  onOpenEvidence: (claimIds: string[]) => void;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** The tag before one caption line: its tier in words, or "Company site" for a generated sentence. */
function tagFor(line: CaptionLine): string | null {
  if (line.site) {
    return 'Company site';
  }
  return line.tier === null ? null : TIER_LABEL[line.tier];
}

/** Statuses that are not a plain documented fact get their own label beside the tier. */
function statusNote(line: CaptionLine): string | null {
  if (line.status === undefined || line.status === 'documented') {
    return null;
  }
  return STATUS_LABEL[line.status];
}

const GLANCE_LABELS: readonly {
  key: keyof Pick<StepGlance, 'makers' | 'sites' | 'materials' | 'openQuestions'>;
  label: string;
}[] = [
  { key: 'makers', label: 'Makers' },
  { key: 'sites', label: 'Candidate sites' },
  { key: 'materials', label: 'Materials' },
  { key: 'openQuestions', label: 'Open questions' },
];

function AtAGlance({ glance }: { glance: StepGlance }): JSX.Element {
  const statements = glance.cited + glance.probable;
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
      {statements > 0 && (
        <p className={styles.mix}>
          {glance.cited} cited {glance.cited === 1 ? 'statement' : 'statements'}
          <span aria-hidden="true"> · </span>
          {glance.probable} probable {glance.probable === 1 ? 'statement' : 'statements'}
        </p>
      )}
      {glance.farthest !== null && (
        <p className={styles.farthest}>
          Farthest candidate site: {glance.farthest.name}, {formatKm(glance.farthest.km)}, straight
          line
        </p>
      )}
    </section>
  );
}

/**
 * The caption band under the stage. Three columns with a fixed height, so nothing moves between
 * steps: the step's title and complete statements, the at-a-glance counts, and the evidence
 * button with the controls and the legend. Each line carries its own tier, so a step is never
 * labelled by a tier its statements do not have.
 */
export function JourneyCaption({
  step,
  index,
  total,
  glance,
  nextTitle,
  controls,
  onOpenEvidence,
}: JourneyCaptionProps) {
  const noteId = useId();
  const hasClaims = step.claimIds.length > 0;

  return (
    <section className={styles.band} aria-label="Current step">
      <div className={styles.text}>
        <div className={styles.metaRow}>
          <p className={styles.meta}>
            <span className={styles.counter}>
              {pad(index + 1)} / {pad(total)}
            </span>
            <span className={styles.eyebrow}>{step.eyebrow}</span>
          </p>
          <button
            type="button"
            className={styles.evidence}
            disabled={!hasClaims}
            aria-describedby={hasClaims ? undefined : noteId}
            onClick={() => onOpenEvidence(step.claimIds)}
          >
            See the evidence
          </button>
        </div>
        <p className={styles.title}>{step.title}</p>
        <div className={styles.lines}>
          {step.lines.map((line, position) => {
            const tag = tagFor(line);
            const status = statusNote(line);
            return (
              <p key={position} className={line.site ? styles.siteLine : styles.line}>
                {tag !== null && (
                  <span
                    className={line.tier === 'probable' ? styles.probableTag : styles.tag}
                    data-tier={line.site ? 'site' : line.tier}
                  >
                    {tag}
                  </span>
                )}
                {line.text}
                {status !== null && <span className={styles.status}> {status}</span>}
              </p>
            );
          })}
          {hasClaims ? null : (
            <p id={noteId} className={styles.note}>
              {nextTitle !== undefined ? `Next: ${nextTitle}` : 'No statements on this step.'}
            </p>
          )}
        </div>
      </div>

      {glance === undefined ? <div /> : <AtAGlance glance={glance} />}

      <div className={styles.side}>{controls}</div>
    </section>
  );
}
