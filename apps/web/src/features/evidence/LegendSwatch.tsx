import type { LegendKind } from './labels';
import styles from './LegendSwatch.module.css';

/** The mark for one legend kind: a solid rule, a dashed rule, a hollow ring, or a dotted rule. */
export function LegendSwatch({ kind }: { kind: LegendKind }): JSX.Element {
  return <span className={styles.swatch} data-kind={kind} aria-hidden="true" />;
}
