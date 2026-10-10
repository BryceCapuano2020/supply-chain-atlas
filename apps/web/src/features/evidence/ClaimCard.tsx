import { useId, useState, type ReactNode, type JSX } from 'react';

import {
  formatUtc,
  indexBundle,
  isUnverifiedSnapshot,
  resolve,
  SCOPE_LABEL,
  shortHash,
  STATUS_LABEL,
  UNVERIFIED_LABEL,
  UNVERIFIED_NOTE,
  unique,
  type BundleIndex,
} from '../../data';

import styles from './ClaimCard.module.css';
import { safeHref } from './links';
import shared from './shared.module.css';
import { TierBadge } from './TierBadge';

import type { Bundle, Citation, Claim, Snapshot, Source } from '../../contract/types';

interface ClaimCardProps {
  bundle: Bundle;
  claim: Claim;
}

export function ClaimCard({ bundle, claim }: ClaimCardProps): JSX.Element {
  const index = indexBundle(bundle);
  const statementId = useId();
  const conflicts = resolve(unique(claim.conflicts_with), index.claims);
  const premises = resolve(unique(claim.premise_claim_ids), index.claims);

  return (
    <article className={styles['card']} aria-labelledby={statementId}>
      <header className={styles['header']}>
        <TierBadge tier={claim.tier} />
        <dl className={styles['facts']}>
          <div>
            <dt className={shared['kicker']}>Status</dt>
            <dd>{STATUS_LABEL[claim.status]}</dd>
          </div>
          <div>
            <dt className={shared['kicker']}>Scope</dt>
            <dd>{SCOPE_LABEL[claim.scope]}</dd>
          </div>
        </dl>
      </header>

      <p id={statementId} className={styles['statement']}>
        {claim.statement}
      </p>

      {claim.citations.length === 0 ? (
        <p className={shared['muted']}>No citation is recorded for this claim.</p>
      ) : (
        <ol className={styles['citations']} aria-label="Citations">
          {claim.citations.map((citation, position) => (
            <CitationItem
              key={`${citation.snapshot_id}-${position}`}
              citation={citation}
              position={position + 1}
              total={claim.citations.length}
              index={index}
            />
          ))}
        </ol>
      )}

      {conflicts.length > 0 && <RelatedClaims heading="Conflicts with" claims={conflicts} />}
      {premises.length > 0 && <RelatedClaims heading="Based on" claims={premises} />}
    </article>
  );
}

interface CitationItemProps {
  citation: Citation;
  position: number;
  total: number;
  index: BundleIndex;
}

function CitationItem({ citation, position, total, index }: CitationItemProps): JSX.Element {
  const source = index.sources.get(citation.source_id);
  const snapshot = index.snapshots.get(citation.snapshot_id);
  const retrieved = snapshot?.retrieved_at ?? source?.retrieved_at;
  const unverified = isUnverifiedSnapshot(snapshot);

  return (
    <li className={styles['citation']}>
      {total > 1 && <p className={shared['kicker']}>{`Citation ${position} of ${total}`}</p>}

      <blockquote className={styles['quote']}>{citation.quote}</blockquote>

      {unverified && (
        <p className={styles['unverified']}>
          <span className={styles['unverifiedTag']}>{UNVERIFIED_LABEL}</span>
          <span>{UNVERIFIED_NOTE}</span>
        </p>
      )}

      <dl className={styles['meta']}>
        <div>
          <dt className={shared['kicker']}>Locator</dt>
          <dd>{citation.locator}</dd>
        </div>
        <div>
          <dt className={shared['kicker']}>Source</dt>
          <dd>
            <SourceName source={source} sourceId={citation.source_id} />
          </dd>
        </div>
        {retrieved !== undefined && (
          <div>
            <dt className={shared['kicker']}>Retrieved</dt>
            <dd>
              <time dateTime={retrieved}>{formatUtc(retrieved)}</time>
            </dd>
          </div>
        )}
        <div>
          <dt className={shared['kicker']}>Snapshot</dt>
          <dd>
            <SnapshotName snapshot={snapshot} snapshotId={citation.snapshot_id} />
          </dd>
        </div>
      </dl>

      {snapshot !== undefined && (
        <details className={styles['excerpt']}>
          <summary className={shared['kicker']}>Snapshot excerpt</summary>
          <p className={styles['excerptText']}>
            {highlightQuote(snapshot.content, citation.quote)}
          </p>
        </details>
      )}
    </li>
  );
}

function SourceName({
  source,
  sourceId,
}: {
  source: Source | undefined;
  sourceId: string;
}): JSX.Element {
  if (source === undefined) {
    return <span>{sourceId}</span>;
  }
  const name = (
    <>
      <span>{source.title}</span>, <span>{source.publisher}</span>
    </>
  );
  const href = safeHref(source.url);
  if (href === null) {
    return (
      <span className={styles['plainSource']}>
        {name}
        {!source.url && <span className={shared['muted']}>No public link</span>}
      </span>
    );
  }
  return (
    <a className={styles['link']} href={href} target="_blank" rel="noreferrer noopener">
      {name}
      <span className={shared['srOnly']}> (opens in a new tab)</span>
    </a>
  );
}

function SnapshotName({
  snapshot,
  snapshotId,
}: {
  snapshot: Snapshot | undefined;
  snapshotId: string;
}): JSX.Element {
  if (snapshot === undefined) {
    return <span>{snapshotId}</span>;
  }
  return (
    <span className={styles['snapshot']}>
      <span>{snapshot.id}</span>
      <span className={styles['hash']}>
        sha256 <code title={snapshot.sha256}>{shortHash(snapshot.sha256)}</code>
      </span>
      <CopyButton value={snapshot.sha256} />
    </span>
  );
}

type CopyState = 'idle' | 'copied' | 'failed';

function CopyButton({ value }: { value: string }): JSX.Element {
  const [state, setState] = useState<CopyState>('idle');

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      setState('copied');
    } catch {
      setState('failed');
    }
  }

  return (
    <span className={styles['copyGroup']}>
      <button
        type="button"
        className={shared['textButton']}
        aria-label="Copy full sha256 hash"
        onClick={() => void copy()}
      >
        Copy
      </button>
      <span role="status" className={shared['muted']}>
        {state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : ''}
      </span>
    </span>
  );
}

function highlightQuote(content: string, quote: string): ReactNode {
  const at = quote.length > 0 ? content.indexOf(quote) : -1;
  if (at < 0) {
    return content;
  }
  return (
    <>
      {content.slice(0, at)}
      <mark className={styles['mark']}>{quote}</mark>
      {content.slice(at + quote.length)}
    </>
  );
}

function RelatedClaims({
  heading,
  claims,
}: {
  heading: string;
  claims: readonly Claim[];
}): JSX.Element {
  // A plain group, not a region: each card would otherwise add two landmarks of the same name.
  return (
    <div className={styles['related']}>
      <p className={shared['kicker']}>{heading}</p>
      <ul className={styles['relatedList']}>
        {claims.map((claim) => (
          <li key={claim.id} className={styles['relatedItem']}>
            <TierBadge tier={claim.tier} />
            <span>{claim.statement}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
