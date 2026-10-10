import { useId } from 'react';
import type { Bundle } from '../contract/types';
import { TierLegend } from '../features/evidence';
import { formatDay, sourceKindCounts, SOURCE_KIND_LABEL } from './facts';
import styles from './Method.module.css';

interface MethodProps {
  bundle: Bundle;
  bundleUrl: string;
}

export function Method({ bundle, bundleUrl }: MethodProps): JSX.Element {
  const headingId = useId();
  const kinds = sourceKindCounts(bundle);
  return (
    <section id="method" className={styles.method} aria-labelledby={headingId}>
      <div className={styles.intro}>
        <p className={styles.kicker}>Method</p>
        <h2 id={headingId} className={styles.title}>
          How to read this atlas
        </h2>
        <p className={styles.lede}>
          Each line on this page is backed by a claim, and each claim by a quote from a source with
          its date and a fingerprint of the page it came from. Nothing is drawn without one.
        </p>
        <div className={styles.scope}>
          <p className={styles.kicker}>Scope</p>
          <p>{bundle.product_scope}</p>
        </div>
      </div>

      <div className={styles.columns}>
        <div className={styles.column}>
          <p>
            <strong>Cited</strong> means a source says this about this product or the companies
            behind it. It is drawn as a solid line.
          </p>
          <p>
            <strong>Probable</strong> means the statement is typical for the material or industry,
            from trade or industry data. It is not confirmed for this product. It is drawn dashed
            and labelled as probable wherever it appears.
          </p>
          <p>
            <strong>Possible path</strong> is not a recorded shipment. It is a faint dotted line
            from an upstream place to the place where the product was bought, showing how far the
            part could have travelled if it came from there.
          </p>
          <TierLegend />
        </div>

        <div className={styles.column}>
          <p className={styles.kicker}>Sources by kind</p>
          <dl className={styles.kinds}>
            {kinds.map((item) => (
              <div key={item.kind} className={styles.kindRow}>
                <dt>{SOURCE_KIND_LABEL[item.kind]}</dt>
                <dd>{item.count}</dd>
              </div>
            ))}
          </dl>
          <p className={styles.meta}>
            Researched{' '}
            <time dateTime={bundle.researched_at}>{formatDay(bundle.researched_at)}</time>.
          </p>
          <p>
            <a className={styles.download} href={bundleUrl} download={`${bundle.id}-bundle.json`}>
              Download the raw bundle (JSON)
            </a>
          </p>
        </div>
      </div>
    </section>
  );
}
