import { TIER_LABEL } from '../../data';

import styles from './TierBadge.module.css';

import type { Tier } from '../../contract/types';
import type { JSX } from 'react';

interface TierBadgeProps {
  tier: Tier;
}

/** Cited is a solid orange rule, probable a dashed ink rule. The word always carries the meaning. */
export function TierBadge({ tier }: TierBadgeProps): JSX.Element {
  return (
    <span className={styles['badge']} data-tier={tier}>
      <span className={styles['key']} data-tier={tier} aria-hidden="true" />
      {TIER_LABEL[tier]}
    </span>
  );
}

/**
 * A company site (E1): a plant or company location a maker operates, not yet tied to this part.
 * It is never tagged as cited.
 */
export function SiteBadge(): JSX.Element {
  return (
    <span className={styles['badge']} data-tier="site">
      <span className={styles['key']} data-tier="site" aria-hidden="true" />
      Company site
    </span>
  );
}

/** A context place: a record about the company, not a place where this part was made. */
export function ContextBadge(): JSX.Element {
  return (
    <span className={styles['badge']} data-tier="context">
      <span className={styles['key']} data-tier="context" aria-hidden="true" />
      Context
    </span>
  );
}
