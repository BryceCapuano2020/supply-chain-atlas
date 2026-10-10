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
  /** The claims this drawer lists. A conflicting claim among them can be reached from this card. */
  listed?: ReadonlySet<string> | undefined;
  /** Scrolls the drawer to a listed claim. Only called for a claim in `listed`. */
  onJump?: ((claimId: string) => void) | undefined;
}

export function ClaimCard({ bundle, claim, listed, onJump }: ClaimCardProps): JSX.Element {
  const index = indexBundle(bundle);
  const statementId = useId();
  const conflicts = resolve(unique(claim.conflicts_with), index.claims);
  const premises = resolve(unique(claim.premise_claim_ids), index.claims);

  return (
    <article
      className={styles['card']}
      aria-labelledby={statementId}
      data-claim-id={claim.id}
      tabIndex={-1}
    >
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

      {conflicts.length > 0 && (
        <RelatedClaims
          heading="Another source says"
          claims={conflicts}
          index={index}
          listed={listed}
          onJump={onJump}
        />
      )}
      {premises.length > 0 && (
        <RelatedClaims
          heading="Based on"
          claims={premises}
          index={index}
          listed={listed}
          onJump={onJump}
        />
      )}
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
  const captured = snapshot?.retrieved_at ?? source?.retrieved_at;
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
          <dt className={shared['kicker']}>Source</dt>
          <dd>
            <SourceName source={source} sourceId={citation.source_id} />
          </dd>
        </div>
        <div>
          <dt className={shared['kicker']}>Where in the source</dt>
          <dd>{citation.locator}</dd>
        </div>
        {captured !== undefined && (
          <div>
            <dt className={shared['kicker']}>Captured</dt>
            <dd>
              <time dateTime={captured}>{formatUtc(captured)}</time>
            </dd>
          </div>
        )}
        <div>
          <dt className={shared['kicker']}>Fingerprint</dt>
          <dd>
            <Fingerprint snapshot={snapshot} snapshotId={citation.snapshot_id} />
          </dd>
        </div>
      </dl>

      {snapshot !== undefined && (
        <details className={styles['excerpt']}>
          <summary className={styles['excerptSummary']}>Show the captured passage</summary>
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

/**
 * The fingerprint of the captured page: its first twelve hash characters, with the full hash copied
 * on request. The snapshot's internal id is kept in the title, out of the reader's way.
 */
function Fingerprint({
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
      <code
        className={styles['hash']}
        title={`Full fingerprint ${snapshot.sha256}. Snapshot ${snapshot.id}`}
      >
        {shortHash(snapshot.sha256)}
      </code>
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

/**
 * Other statements this one is tied to. A statement in the same list is reached by its own button;
 * one outside the list is named, without a link.
 */
function RelatedClaims({
  heading,
  claims,
  index,
  listed,
  onJump,
}: {
  heading: string;
  claims: readonly Claim[];
  index: BundleIndex;
  listed: ReadonlySet<string> | undefined;
  onJump: ((claimId: string) => void) | undefined;
}): JSX.Element {
  // A plain group, not a region: each card would otherwise add two landmarks of the same name.
  return (
    <div className={styles['related']}>
      <p className={shared['kicker']}>{heading}</p>
      <ul className={styles['relatedList']}>
        {claims.map((claim) => {
          const sourceId = claim.citations[0]?.source_id;
          const publisher =
            sourceId === undefined ? undefined : index.sources.get(sourceId)?.publisher;
          const reachable = onJump !== undefined && listed?.has(claim.id) === true;
          return (
            <li key={claim.id} className={styles['relatedItem']}>
              <TierBadge tier={claim.tier} />
              <span className={styles['relatedText']}>
                <span>{claim.statement}</span>
                {publisher !== undefined && <span className={shared['muted']}>{publisher}</span>}
              </span>
              {reachable && (
                <button
                  type="button"
                  className={shared['textButton']}
                  onClick={() => {
                    onJump(claim.id);
                  }}
                >
                  Show it in this list
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
