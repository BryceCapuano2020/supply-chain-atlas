import styles from './LegendSwatch.module.css';

import type { LegendKind } from '../../data';
import type { JSX } from 'react';

/** The mark for one legend kind: a solid rule, a dashed rule, a hollow ring, or a dotted rule. */
export function LegendSwatch({ kind }: { kind: LegendKind }): JSX.Element {
  return <span className={styles['swatch']} data-kind={kind} aria-hidden="true" />;
}
