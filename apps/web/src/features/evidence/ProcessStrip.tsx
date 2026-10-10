import { useId, useMemo, type JSX } from 'react';

import {
  indexBundle,
  padNumber,
  processesForNode,
  resolve,
  tierOfClaims,
  unique,
} from '../../data';

import styles from './ProcessStrip.module.css';
import shared from './shared.module.css';
import { TierBadge } from './TierBadge';

import type { Bundle } from '../../contract/types';

interface ProcessStripProps {
  bundle: Bundle;
  nodeId: string;
  onOpenEvidence: (claimIds: string[], title: string) => void;
}

export function ProcessStrip({
  bundle,
  nodeId,
  onOpenEvidence,
}: ProcessStripProps): JSX.Element | null {
  const headingId = useId();
  const index = indexBundle(bundle);
  const steps = useMemo(() => processesForNode(bundle, nodeId), [bundle, nodeId]);

  if (steps.length === 0) {
    return null;
  }

  return (
    <section className={styles['section']} aria-labelledby={headingId}>
      <h3 id={headingId} className={shared['kicker']}>
        How it is made
      </h3>
      <ol className={styles['steps']}>
        {steps.map((step) => {
          const place = step.place_id === null ? undefined : index.places.get(step.place_id);
          const tier = tierOfClaims(resolve(unique(step.claim_ids), index.claims));
          return (
            <li key={step.id} className={styles['step']}>
              <p className={styles['number']}>{padNumber(step.order)}</p>
              <h4 className={styles['title']}>{step.title}</h4>
              <p className={styles['summary']}>{step.summary}</p>
              {place !== undefined && (
                <p className={styles['place']}>
                  <span className={shared['kicker']}>Place</span> {place.label}
                </p>
              )}
              <div className={styles['footer']}>
                <TierBadge tier={tier} />
                <button
                  type="button"
                  className={shared['textButton']}
                  aria-label={`Open evidence for step: ${step.title}`}
                  onClick={() => {
                    onOpenEvidence(step.claim_ids, step.title);
                  }}
                >
                  Evidence
                </button>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
