import { useId, useState, type ReactNode, type JSX } from 'react';

import {
  indexBundle,
  isUnverifiedSnapshot,
  resolve,
  SCOPE_LABEL,
  formatUtc,
  shortHash,
  STATUS_LABEL,
  unique,
  UNVERIFIED_NOTE,
  UNVERIFIED_TAG,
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
  const [linkCopied, setLinkCopied] = useState(false);
  const subject = index.nodes.get(claim.subject_id);
  const conflicts = resolve(unique(claim.conflicts_with), index.claims);
  const premises = resolve(unique(claim.premise_claim_ids), index.claims);
  const copyFindingLink = async (): Promise<void> => {
    const url = new URL(window.location.href);
    // A stale selection must not make a global finding appear to belong to a part.
    url.searchParams.delete('part');
    if (subject?.kind === 'component') url.searchParams.set('part', subject.id);
    url.searchParams.set('claim', claim.id);
    try {
      await navigator.clipboard.writeText(url.toString());
      setLinkCopied(true);
    } catch {
      setLinkCopied(false);
    }
  };

  return (
    <article
      className={styles['card']}
      aria-labelledby={statementId}
      data-claim-id={claim.id}
      tabIndex={-1}
    >
      <header className={styles['header']}>
        <TierBadge tier={claim.tier} />
        <span className={styles['applicability']}>Applies to: {SCOPE_LABEL[claim.scope]}</span>
        <button
          type="button"
          className={shared['textButton']}
          onClick={() => {
            void copyFindingLink();
          }}
        >
          {linkCopied ? 'Link copied' : 'Copy link to this finding'}
        </button>
      </header>

      <p id={statementId} className={styles['statement']}>
        {claim.statement}
      </p>

      {claim.citations.length === 0 ? (
        <p className={shared['muted']}>No citation is recorded for this statement.</p>
      ) : (
        <ol className={styles['citations']} aria-label="Citations">
          {claim.citations.map((citation, position) => (
            <CitationItem
              key={`${citation.snapshot_id}-${position}`}
              citation={citation}
              position={position + 1}
              total={claim.citations.length}
              index={index}
              status={STATUS_LABEL[claim.status]}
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
  status: string;
}

function CitationItem({
  citation,
  position,
  total,
  index,
  status,
}: CitationItemProps): JSX.Element {
  const source = index.sources.get(citation.source_id);
  const snapshot = index.snapshots.get(citation.snapshot_id);
  const captured = snapshot?.retrieved_at ?? source?.retrieved_at;
  const unverified = isUnverifiedSnapshot(snapshot);

  return (
    <li className={styles['citation']}>
      {total > 1 && <p className={shared['kicker']}>{`Citation ${position} of ${total}`}</p>}

      <blockquote className={styles['quote']}>{citation.quote}</blockquote>

      <p className={styles['sourceLine']}>
        <SourceName source={source} sourceId={citation.source_id} />
      </p>

      {unverified && (
        <p className={styles['unverified']}>
          <span className={styles['unverifiedTag']}>{UNVERIFIED_TAG}</span>
          <span>{UNVERIFIED_NOTE}</span>
        </p>
      )}

      <details className={styles['excerpt']}>
        <summary className={styles['excerptSummary']}>Capture details</summary>
        <dl className={styles['meta']}>
          <div>
            <dt className={shared['kicker']}>Claim status</dt>
            <dd>{status}</dd>
          </div>
          <div>
            <dt className={shared['kicker']}>Where in the source</dt>
            <dd>{citation.locator}</dd>
          </div>
          {captured !== undefined && (
            <div>
              <dt className={shared['kicker']}>Checked on</dt>
              <dd>
                <time dateTime={captured}>{formatUtc(captured)}</time>
              </dd>
            </div>
          )}
          <div>
            <dt className={shared['kicker']}>Record ID</dt>
            <dd>
              <RecordId snapshot={snapshot} snapshotId={citation.snapshot_id} />
            </dd>
          </div>
        </dl>
      </details>

      {snapshot !== undefined && (
        <details className={styles['excerpt']}>
          <summary className={styles['excerptSummary']}>Read surrounding text</summary>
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
 * The record ID of the checked page: its first twelve characters of the SHA-256 hash, with the full hash
 * copied on request. The snapshot's internal id is kept in the title, out of the reader's way.
 */
function RecordId({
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
      <code className={styles['hash']} title={`Full record ID ${snapshot.sha256}`}>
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
        aria-label="Copy the full record ID"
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
                  Show in this list
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
