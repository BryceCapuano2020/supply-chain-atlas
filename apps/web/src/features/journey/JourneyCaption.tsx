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
  /** Counts for the evidence line. Omit to leave the line out. */
  glance?: StepGlance | undefined;
  /** Title of the step after this one, named when this step has no statements to show. */
  nextTitle?: string | undefined;
  /** The journey transport: previous, play or pause, next. */
  controls?: ReactNode;
  /** The stepper, drawn across the full width of the band under the text and the controls. */
  stepper?: ReactNode;
  onOpenEvidence: (claimIds: string[]) => void;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** The tag before one caption line: its tier in words, or "Company site" for a generated sentence. */
function tagFor(line: CaptionLine): string | null {
  if (line.site) {
    return 'Candidate site';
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

/** One caption line: its tag in words, then the complete statement. */
function Line({ line, large = false }: { line: CaptionLine; large?: boolean }): JSX.Element {
  const tag = tagFor(line);
  const status = statusNote(line);
  return (
    <p className={large ? styles['lead'] : styles['line']}>
      {tag !== null && (
        <span
          className={line.tier === 'probable' ? styles['probableTag'] : styles['tag']}
          data-tier={line.site ? 'site' : line.tier}
        >
          {tag}
        </span>
      )}
      {line.scope === 'company_context' && (
        <span className={styles['contextTag']} data-scope="company_context">
          Company context
        </span>
      )}
      {status !== null && <span className={styles['status']}>{status} </span>}
      {line.text}
    </p>
  );
}

/**
 * The caption band under the figures, at a fixed height. The first row is the stepper, across the full
 * width. Beneath it, the text of the step on the left: the counter and the beat, the part's name, the lead
 * statement set at 20 px (at most two lines), and one line of the statement that follows it. On the
 * right: the transport, the evidence button, and one line of the step's evidence mix. The intro sets its
 * standfirst large instead of a part name.
 */
export function JourneyCaption({
  step,
  index,
  total,
  glance,
  nextTitle,
  controls,
  stepper,
  onOpenEvidence,
}: JourneyCaptionProps) {
  const noteId = useId();
  const hasClaims = step.claimIds.length > 0;
  const isIntro = step.kind === 'intro';
  const hook = step.lines[0]?.text ?? step.title;
  // The band shows two statements: the lead, and one line beneath it. The rest are in the evidence.
  const [lead, second] = isIntro ? [] : step.lines;

  return (
    <section className={styles['band']} aria-label="Current step">
      {stepper !== undefined && <div className={styles['stepperSlot']}>{stepper}</div>}

      <div className={styles['body']}>
        <div className={styles['text']}>
          <p className={styles['meta']}>
            <span className={styles['counter']}>
              {pad(index + 1)} / {pad(total)}
            </span>
            <span className={styles['eyebrow']}>{isIntro ? step.title : step.eyebrow}</span>
          </p>
          {isIntro ? (
            <p className={styles['hook']}>{hook}</p>
          ) : (
            <>
              <p className={styles['title']}>{step.title}</p>
              {lead !== undefined && <Line line={lead} large />}
              {second !== undefined && <Line line={second} />}
            </>
          )}
          {hasClaims ? null : (
            <p id={noteId} className={styles['note']}>
              {nextTitle !== undefined ? `Next: ${nextTitle}` : 'No statements on this step.'}
            </p>
          )}
        </div>

        <div className={styles['side']}>
          {controls}
          {hasClaims && (
            <div className={styles['actions']}>
              <button
                type="button"
                className={styles['evidence']}
                onClick={() => {
                  onOpenEvidence(step.claimIds);
                }}
              >
                View evidence
              </button>
            </div>
          )}
          {hasClaims &&
            glance !== undefined &&
            (glance.cited > 0 || glance.probable > 0 || glance.openQuestions > 0) && (
              <p className={styles['mix']}>
                {glance.cited} cited <span aria-hidden="true">·</span> {glance.probable} context{' '}
                <span aria-hidden="true">·</span> {glance.openQuestions} open{' '}
                {glance.openQuestions === 1 ? 'question' : 'questions'}
              </p>
            )}
        </div>
      </div>
    </section>
  );
}
