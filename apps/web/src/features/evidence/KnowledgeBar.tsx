import { knowledgeSegments, knowledgeSentence, type KnowledgeCounts } from './knowledge';
import styles from './KnowledgeBar.module.css';
import shared from './shared.module.css';

import type { JSX } from 'react';

/**
 * How much the atlas knows about one part: a thin split bar of cited statements, probable
 * statements and open questions, with the numbers written out beside it.
 */
export function KnowledgeBar({ counts }: { counts: KnowledgeCounts }): JSX.Element {
  const segments = knowledgeSegments(counts);
  return (
    <figure
      className={styles['figure']}
      aria-label={`How much we know: ${knowledgeSentence(counts)}`}
    >
      <p className={shared['kicker']}>How much we know</p>
      <div className={styles['bar']} aria-hidden="true">
        {segments.map((segment) =>
          segment.share > 0 ? (
            <span
              key={segment.key}
              className={styles['segment']}
              data-segment={segment.key}
              style={{ width: `${(segment.share * 100).toFixed(2)}%` }}
            />
          ) : null,
        )}
      </div>
      <p className={styles['words']}>{knowledgeSentence(counts)}</p>
    </figure>
  );
}
