import { catalogNumberLabel } from '../data';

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
 * The compact masthead: the eyebrow, title, human question and build description. The journey's
 * opening caption carries the finding, so the first screen states it once.
 */
export function Masthead({ bundle }: { bundle: Bundle }): JSX.Element {
  return (
    <div className={styles['masthead']}>
      <p className={styles['eyebrow']}>{eyebrowOf(bundle)}</p>
      <div className={styles['head']}>
        <h1 className={styles['title']}>{bundle.title}</h1>
        <p className={styles['question']}>Who made its parts?</p>
        <p className={styles['subtitle']}>{bundle.subtitle}</p>
      </div>
    </div>
  );
}
