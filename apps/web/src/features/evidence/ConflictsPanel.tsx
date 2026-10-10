import { useId, type JSX } from 'react';

import styles from './ConflictsPanel.module.css';
import shared from './shared.module.css';

import type { ConflictPair, ConflictSide } from '../../data';

interface ConflictsPanelProps {
  pairs: readonly ConflictPair[];
  /** Name of each part a pair is about, by node id. */
  labels: ReadonlyMap<string, string>;
  heading: string;
  /** Heading level of the title, so the panel sits under the right parent. */
  level?: 2 | 3;
  emptyText: string;
  onOpenEvidence: (claimIds: string[], title: string) => void;
}

function SideCell({
  side,
  label,
  onOpenEvidence,
}: {
  side: ConflictSide;
  label: string;
  onOpenEvidence: (claimIds: string[], title: string) => void;
}): JSX.Element {
  const source = side.sourceTitle ?? 'No source recorded';
  return (
    <div className={styles['side']}>
      <p className={shared['kicker']}>{label}</p>
      <p className={styles['source']}>
        {source}
        {side.publisher !== null && <span className={styles['publisher']}>, {side.publisher}</span>}
      </p>
      <p className={styles['statement']}>{side.claim.statement}</p>
      <button
        type="button"
        className={shared['textButton']}
        aria-label={`Evidence for ${label.toLowerCase()}: ${source}`}
        onClick={() => {
          onOpenEvidence([side.claim.id], source);
        }}
      >
        Evidence
      </button>
    </div>
  );
}

/**
 * Where the sources disagree (`conflicts_with`). Each conflict is a pair: what one source says,
 * against what another says, with the evidence for each side. Nothing is resolved here.
 */
export function ConflictsPanel({
  pairs,
  labels,
  heading,
  level = 2,
  emptyText,
  onOpenEvidence,
}: ConflictsPanelProps): JSX.Element {
  const headingId = useId();
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <section className={styles['panel']} aria-labelledby={headingId}>
      <Heading id={headingId} className={styles['title']}>
        {heading}
      </Heading>
      {pairs.length === 0 ? (
        <p className={shared['muted']}>{emptyText}</p>
      ) : (
        <ol className={styles['pairs']}>
          {pairs.map((pair) => (
            <li key={pair.id} className={styles['pair']}>
              {labels.has(pair.subjectId) && (
                <p className={shared['kicker']}>{labels.get(pair.subjectId)}</p>
              )}
              <div className={styles['grid']}>
                <SideCell
                  side={pair.first}
                  label="One source says"
                  onOpenEvidence={onOpenEvidence}
                />
                <span className={styles['against']} aria-hidden="true">
                  against
                </span>
                <SideCell
                  side={pair.second}
                  label="Another source says"
                  onOpenEvidence={onOpenEvidence}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
