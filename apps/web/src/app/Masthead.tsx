import type { Bundle } from '../contract/types';
import { mastheadFacts } from './facts';
import { standfirstFor } from './standfirst';
import styles from './Page.module.css';

export function Masthead({ bundle }: { bundle: Bundle }): JSX.Element {
  const facts = mastheadFacts(bundle);
  const standfirst = standfirstFor(bundle.product_scope);
  return (
    <div className={styles.masthead}>
      <div className={styles.mastTitle}>
        <p className={styles.kicker}>Product study</p>
        <h1 className={styles.title}>{bundle.title}</h1>
        <p className={styles.subtitle}>{bundle.subtitle}</p>
      </div>
      <div className={styles.mastSide}>
        {standfirst !== null && <p className={styles.standfirst}>{standfirst}</p>}
        <dl className={styles.facts}>
          <div>
            <dt className={styles.kicker}>Components</dt>
            <dd className={styles.factValue}>{facts.components}</dd>
          </div>
          <div>
            <dt className={styles.kicker}>Sources</dt>
            <dd className={styles.factValue}>{facts.sources}</dd>
          </div>
          <div className={styles.factClaims}>
            <dt className={styles.kicker}>Claims</dt>
            <dd className={styles.factValue}>
              {facts.cited} <span className={styles.factUnit}>cited</span>
              <span className={styles.factSep}> · </span>
              {facts.probable} <span className={styles.factUnit}>probable</span>
            </dd>
          </div>
          <div>
            <dt className={styles.kicker}>Open questions</dt>
            <dd className={styles.factValue}>{facts.openQuestions}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
