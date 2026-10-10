import { tierCounts } from '../data';

import styles from './Page.module.css';

import type { Bundle } from '../contract/types';
import type { JSX } from 'react';

/**
 * The masthead: the product title and subtitle on the left, and the four facts in one ruled row on
 * the right, aligned to the baseline of the title. The page's one heading is the title.
 */
export function Masthead({ bundle }: { bundle: Bundle }): JSX.Element {
  const counts = tierCounts(bundle);
  const facts = {
    components: bundle.nodes.filter((node) => node.kind === 'component').length,
    sources: bundle.sources.length,
    openQuestions: bundle.gaps.length,
  };
  return (
    <div className={styles['masthead']}>
      <p className={styles['kicker']}>Product study</p>
      <h1 className={styles['title']}>{bundle.title}</h1>
      <p className={styles['subtitle']}>{bundle.subtitle}</p>
      <dl className={styles['facts']}>
        <div>
          <dt className={styles['kicker']}>Parts</dt>
          <dd className={styles['factValue']}>{facts.components}</dd>
        </div>
        <div>
          <dt className={styles['kicker']}>Sources</dt>
          <dd className={styles['factValue']}>{facts.sources}</dd>
        </div>
        <div className={styles['factStatements']}>
          <dt className={styles['kicker']}>Statements</dt>
          <dd className={styles['factValue']}>
            {counts.cited} <span className={styles['factUnit']}>cited</span>
            <span className={styles['factSep']}> · </span>
            {counts.probable} <span className={styles['factUnit']}>probable</span>
          </dd>
        </div>
        <div>
          <dt className={styles['kicker']}>Open questions</dt>
          <dd className={styles['factValue']}>{facts.openQuestions}</dd>
        </div>
      </dl>
    </div>
  );
}
