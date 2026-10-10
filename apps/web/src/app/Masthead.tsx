import { catalogNumberLabel, tierCounts } from '../data';

import styles from './Masthead.module.css';

import type { Bundle } from '../contract/types';
import type { JSX } from 'react';

/**
 * The eyebrow: the catalogue number and the category, as "Field note 001 · <category>". A 2.0 bundle has
 * neither, so it reads "Product study".
 */
export function eyebrowOf(bundle: Bundle): string {
  const parts: string[] = [];
  if (bundle.number !== undefined) {
    parts.push(catalogNumberLabel(bundle.number));
  }
  if (bundle.category !== undefined && bundle.category.trim() !== '') {
    parts.push(bundle.category);
  }
  return parts.length > 0 ? parts.join(' · ') : 'Product study';
}

/**
 * The masthead: the eyebrow, then the title in display serif with its subtitle, the four facts as a
 * ruled row beside the title (its figures on the title's baseline), and the summary as a standfirst
 * under them, on a measure of about sixty characters. The page's one heading is the title.
 */
export function Masthead({ bundle }: { bundle: Bundle }): JSX.Element {
  const counts = tierCounts(bundle);
  const components = bundle.nodes.filter((node) => node.kind === 'component').length;
  return (
    <div className={styles['masthead']}>
      <p className={styles['eyebrow']}>{eyebrowOf(bundle)}</p>
      <div className={styles['head']}>
        <h1 className={styles['title']}>{bundle.title}</h1>
        <dl className={styles['facts']}>
          <div>
            <dt>Parts</dt>
            <dd>{components}</dd>
          </div>
          <div>
            <dt>Sources</dt>
            <dd>{bundle.sources.length}</dd>
          </div>
          <div className={styles['statements']}>
            <dt>Statements</dt>
            <dd>
              <span>{counts.cited}</span> <span className={styles['unit']}>cited</span>
              <span className={styles['sep']}> · </span>
              <span>{counts.probable}</span> <span className={styles['unit']}>probable</span>
            </dd>
          </div>
          <div>
            <dt>Open questions</dt>
            <dd>{bundle.gaps.length}</dd>
          </div>
        </dl>
        <p className={styles['subtitle']}>{bundle.subtitle}</p>
      </div>
      {bundle.summary !== undefined && bundle.summary.trim() !== '' && (
        <p className={styles['standfirst']}>{bundle.summary}</p>
      )}
    </div>
  );
}
