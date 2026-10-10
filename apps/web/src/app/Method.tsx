import { memo, useId, useMemo, type JSX } from 'react';

import {
  formatDay,
  indexBundle,
  SOURCE_KIND_LABEL,
  sourceKindCounts,
  unverifiedCitationCount,
  unverifiedSentence,
} from '../data';
import { TierLegend } from '../features/evidence';

import styles from './Method.module.css';

import type { Bundle } from '../contract/types';

interface MethodProps {
  bundle: Bundle;
  bundleUrl: string;
}

function MethodView({ bundle, bundleUrl }: MethodProps): JSX.Element {
  const headingId = useId();
  const kinds = useMemo(() => sourceKindCounts(bundle), [bundle]);
  const unverified = useMemo(
    () => unverifiedCitationCount(bundle.claims, indexBundle(bundle).snapshots),
    [bundle],
  );
  return (
    <section id="method" className={styles['method']} aria-labelledby={headingId}>
      <div className={styles['intro']}>
        <p className={styles['kicker']}>Method</p>
        <h2 id={headingId} tabIndex={-1} className={styles['title']}>
          How to read this atlas
        </h2>
        <p className={styles['lede']}>
          Every sourced line has a statement behind it, and each statement a quote from a source
          with its date and a fingerprint of the page it came from. Possible paths are not recorded
          shipments. They are drawn only to show distance.
        </p>
        <div className={styles['scope']}>
          <p className={styles['kicker']}>Scope</p>
          <p>{bundle.product_scope}</p>
        </div>
      </div>

      <div className={styles['columns']}>
        <div className={styles['column']}>
          <TierLegend />
        </div>

        <div className={styles['column']}>
          <p className={styles['kicker']}>Sources by kind</p>
          <dl className={styles['kinds']}>
            {kinds.map((item) => (
              <div key={item.kind} className={styles['kindRow']}>
                <dt>{SOURCE_KIND_LABEL[item.kind]}</dt>
                <dd>{item.count}</dd>
              </div>
            ))}
          </dl>
          {unverified > 0 && (
            <p className={styles['verification']}>
              {unverifiedSentence(unverified)}. Each is marked Not re-verified where it is cited.
            </p>
          )}
          <p className={styles['meta']}>
            Researched{' '}
            <time dateTime={bundle.researched_at}>{formatDay(bundle.researched_at)}</time>.
          </p>
          <p>
            <a
              className={styles['download']}
              href={bundleUrl}
              download={`${bundle.id}-bundle.json`}
            >
              Data (JSON)
            </a>
          </p>
        </div>
      </div>
    </section>
  );
}

export const Method = memo(MethodView);
