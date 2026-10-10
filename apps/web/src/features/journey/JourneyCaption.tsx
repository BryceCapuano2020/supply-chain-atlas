import { useId, type ReactNode, type JSX } from 'react';

import { STATUS_LABEL, TIER_LABEL } from '../../data';

import styles from './JourneyCaption.module.css';

import type { JourneyStep } from './buildJourney';
import type { StepGlance } from './glance';
import type { CaptionLine } from './statements';

interface JourneyCaptionProps {
  step: JourneyStep;
  /** Zero-based position of the step. */
  index: number;
  total: number;
  /** Counts for the at-a-glance row. Omit to leave the row out. */
  glance?: StepGlance | undefined;
  /** Title of the step after this one, named when this step has no statements to show. */
  nextTitle?: string | undefined;
  /** The journey controls, shown in the right-hand column above the at-a-glance row. */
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

/** One compact row: four number and label pairs, then one line of the step's statement mix. */
function AtAGlance({ glance }: { glance: StepGlance }): JSX.Element {
  const statements = glance.cited + glance.probable;
  return (
    <section className={styles['glance']} aria-label="At a glance">
      <p className={styles['kicker']}>At a glance</p>
      <dl className={styles['figures']}>
        {GLANCE_LABELS.map((item) => (
          <div key={item.key} className={styles['figure']}>
            <dt className={styles['figureLabel']}>{item.label}</dt>
            <dd className={styles['figureValue']}>{glance[item.key]}</dd>
          </div>
        ))}
      </dl>
      {statements > 0 && (
        <p className={styles['mix']}>
          {glance.cited} cited {glance.cited === 1 ? 'statement' : 'statements'}
          <span aria-hidden="true"> · </span>
          {glance.probable} probable {glance.probable === 1 ? 'statement' : 'statements'}
        </p>
      )}
    </section>
  );
}

/**
 * The caption band under the stage. Fixed height, so nothing moves between steps: the step's
 * counter, title and at most two complete statements on the left, with the evidence button; the
 * journey controls and the at-a-glance row on the right. On the intro, the product name is the
 * eyebrow and the standfirst is the large line, so the hook is said once and set large.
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
  const isIntro = step.kind === 'intro';
  const hook = step.lines[0]?.text ?? step.title;

  return (
    <section className={styles['band']} aria-label="Current step">
      <div className={styles['text']}>
        <div className={styles['metaRow']}>
          <p className={styles['meta']}>
            <span className={styles['counter']}>
              {pad(index + 1)} / {pad(total)}
            </span>
            <span className={styles['eyebrow']}>{isIntro ? step.title : step.eyebrow}</span>
          </p>
          <button
            type="button"
            className={styles['evidence']}
            disabled={!hasClaims}
            aria-describedby={hasClaims ? undefined : noteId}
            onClick={() => {
              onOpenEvidence(step.claimIds);
            }}
          >
            See the evidence
          </button>
        </div>
        {isIntro ? (
          <p className={styles['hook']}>{hook}</p>
        ) : (
          <p className={styles['title']}>{step.title}</p>
        )}
        {!isIntro && (
          <div className={styles['lines']}>
            {step.lines.map((line, position) => {
              const tag = tagFor(line);
              const status = statusNote(line);
              return (
                <p key={position} className={line.site ? styles['siteLine'] : styles['line']}>
                  {tag !== null && (
                    <span
                      className={line.tier === 'probable' ? styles['probableTag'] : styles['tag']}
                      data-tier={line.site ? 'site' : line.tier}
                    >
                      {tag}
                    </span>
                  )}
                  {line.text}
                  {status !== null && <span className={styles['status']}> {status}</span>}
                </p>
              );
            })}
          </div>
        )}
        {hasClaims ? null : (
          <p id={noteId} className={styles['note']}>
            {nextTitle !== undefined ? `Next: ${nextTitle}` : 'No statements on this step.'}
          </p>
        )}
      </div>

      <div className={styles['side']}>
        {controls}
        {glance === undefined ? null : <AtAGlance glance={glance} />}
      </div>
    </section>
  );
}
