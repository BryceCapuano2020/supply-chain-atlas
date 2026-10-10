import type { Tier } from '../../contract/types';
import { TIER_LABEL } from './labels';
import styles from './TierBadge.module.css';

interface TierBadgeProps {
  tier: Tier;
}

/** Cited is a solid orange rule, probable a dashed ink rule. The word always carries the meaning. */
export function TierBadge({ tier }: TierBadgeProps): JSX.Element {
  return (
    <span className={styles.badge} data-tier={tier}>
      <span className={styles.key} data-tier={tier} aria-hidden="true" />
      {TIER_LABEL[tier]}
    </span>
  );
}
