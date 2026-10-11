import { useId, useMemo, type JSX } from 'react';

import {
  indexBundle,
  padNumber,
  processesForNode,
  resolve,
  tierOfClaims,
  unique,
  SCOPE_LABEL,
} from '../../data';

import styles from './ProcessStrip.module.css';
import shared from './shared.module.css';
import { TierBadge } from './TierBadge';

import type { Bundle, ProcessStep } from '../../contract/types';

interface ProcessStripProps {
  bundle: Bundle;
  nodeId: string;
  onOpenEvidence: (claimIds: string[], title: string) => void;
}

/** The publisher of the first source a step cites, or null when no source is recorded for it. */
function describedBy(bundle: Bundle, step: ProcessStep): string | null {
  const index = indexBundle(bundle);
  for (const claim of resolve(unique(step.claim_ids), index.claims)) {
    const source =
      claim.citations[0] === undefined
        ? undefined
        : index.sources.get(claim.citations[0].source_id);
    if (source !== undefined) {
      return source.publisher.split(' (')[0]?.trim() ?? source.publisher;
    }
  }
  return null;
}

/**
 * The manufacturing steps of one part, numbered in order. Each step says whose description it is, the
 * publisher of the source it cites, so a reader can tell a maker's own account from a trade report.
 */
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
      <div className={styles['head']}>
        <p className={shared['kicker']}>Manufacturing</p>
        <h3 id={headingId} className={styles['heading']}>
          Manufacturing evidence
        </h3>
      </div>
      <ol className={styles['steps']}>
        {steps.map((step) => {
          const place = step.place_id === null ? undefined : index.places.get(step.place_id);
          const tier = tierOfClaims(resolve(unique(step.claim_ids), index.claims));
          const publisher = describedBy(bundle, step);
          const scopes = unique(
            step.claim_ids.flatMap((id) => {
              const scope = index.claims.get(id)?.scope;
              return scope === undefined ? [] : [scope];
            }),
          );
          return (
            <li key={step.id} className={styles['step']}>
              <p className={styles['number']}>{padNumber(step.order)}</p>
              <h4 className={styles['title']}>{step.title}</h4>
              <p className={styles['summary']}>{step.summary}</p>
              <dl className={styles['meta']}>
                <div>
                  <dt>Applies to</dt>
                  <dd>
                    {scopes.map((scope) => SCOPE_LABEL[scope]).join(' · ') || 'Scope not recorded'}
                  </dd>
                </div>
                {place !== undefined && (
                  <div>
                    <dt>Place</dt>
                    <dd>{place.label}</dd>
                  </div>
                )}
                <div>
                  <dt>Described by</dt>
                  <dd>{publisher ?? 'No source recorded'}</dd>
                </div>
              </dl>
              <div className={styles['footer']}>
                <TierBadge tier={tier} />
                <button
                  type="button"
                  className={styles['evidence']}
                  aria-label={`View evidence: the step ${step.title}`}
                  onClick={() => {
                    onOpenEvidence(step.claim_ids, step.title);
                  }}
                >
                  View evidence
                </button>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
