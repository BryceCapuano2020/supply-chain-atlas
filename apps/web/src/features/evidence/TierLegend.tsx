import type { Tier } from '../../contract/types';
import { TIER_LEGEND } from './labels';
import badge from './TierBadge.module.css';
import styles from './TierLegend.module.css';

const TIERS: readonly Tier[] = ['cited', 'probable'];

export function TierLegend(): JSX.Element {
  return (
    <section className={styles.legend} aria-label="Evidence tiers">
      <ul className={styles.list}>
        {TIERS.map((tier) => (
          <li key={tier} className={styles.item}>
            <span className={badge.key} data-tier={tier} aria-hidden="true" />
            <span>{TIER_LEGEND[tier]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
