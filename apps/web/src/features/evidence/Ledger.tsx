import { memo, useEffect, useId, useMemo, useRef, useState, type JSX } from 'react';

import {
  chainClaimIds,
  countTierIds,
  gapsForNode,
  headlineClaim,
  indexBundle,
  padNumber,
  resolve,
  unique,
  type BundleIndex,
  type TierCounts,
} from '../../data';

import { KnowledgeBar } from './KnowledgeBar';
import styles from './Ledger.module.css';
import shared from './shared.module.css';
import { TierBadge } from './TierBadge';

import type { Bundle, BundleNode, Claim } from '../../contract/types';

interface LedgerProps {
  bundle: Bundle;
  activeNodeId: string | null;
  onSelectNode: (id: string) => void;
  onOpenEvidence: (claimIds: string[], title: string) => void;
}

type LedgerFilter = 'all' | 'cited' | 'probable';

const FILTERS: readonly { id: LedgerFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'cited', label: 'Cited only' },
  { id: 'probable', label: 'Has probable' },
];

interface LedgerRow {
  node: BundleNode;
  number: number;
  headline: Claim | undefined;
  counts: TierCounts;
  /** Open questions filed under this part. */
  open: number;
  claimIds: string[];
  hero: boolean;
  searchText: string;
}

function buildRows(bundle: Bundle, index: BundleIndex): LedgerRow[] {
  return bundle.nodes
    .filter((node) => node.kind === 'component')
    .map((node, position) => {
      const claimIds = chainClaimIds(bundle, node.id);
      const own = resolve(unique(node.claim_ids), index.claims);
      return {
        node,
        number: position + 1,
        headline: headlineClaim(node, index.claims),
        counts: countTierIds(claimIds, index.claims),
        open: gapsForNode(bundle, node.id).length,
        claimIds,
        hero: bundle.hero_node_ids.includes(node.id),
        searchText: [node.label, ...own.map((claim) => claim.value)].join(' ').toLowerCase(),
      };
    });
}

function matchesFilter(row: LedgerRow, filter: LedgerFilter): boolean {
  if (filter === 'cited') {
    return row.counts.cited > 0 && row.counts.probable === 0;
  }
  if (filter === 'probable') {
    return row.counts.probable > 0;
  }
  return true;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

function LedgerView({
  bundle,
  activeNodeId,
  onSelectNode,
  onOpenEvidence,
}: LedgerProps): JSX.Element {
  const headingId = useId();
  const inputId = useId();
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const index = indexBundle(bundle);
  const rows = useMemo(() => buildRows(bundle, index), [bundle, index]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<LedgerFilter>('all');

  const needle = query.trim().toLowerCase();
  const visible = rows.filter(
    (row) => matchesFilter(row, filter) && (needle === '' || row.searchText.includes(needle)),
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (isTypingTarget(event.target) || document.querySelector('[aria-modal="true"]') !== null) {
        return;
      }
      event.preventDefault();
      inputRef.current?.focus();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const countText =
    rows.length === 0
      ? 'This bundle lists no parts.'
      : `Showing ${visible.length} of ${rows.length} parts`;

  return (
    <section className={styles['ledger']} aria-labelledby={headingId}>
      <div className={styles['heading']}>
        <p className={shared['kicker']}>Index</p>
        <h2 id={headingId} className={styles['title']}>
          Parts
        </h2>
      </div>

      <div className={styles['controls']}>
        <div className={styles['search']}>
          <label htmlFor={inputId} className={shared['kicker']}>
            Search parts
          </label>
          <input
            ref={inputRef}
            id={inputId}
            type="search"
            className={styles['input']}
            value={query}
            autoComplete="off"
            spellCheck={false}
            aria-describedby={hintId}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
          />
          <p id={hintId} className={shared['muted']}>
            Press <kbd className={styles['key']}>/</kbd> to search
          </p>
        </div>

        <div role="group" aria-label="Filter parts" className={styles['chips']}>
          {FILTERS.map((option) => (
            <button
              key={option.id}
              type="button"
              className={styles['chip']}
              aria-pressed={filter === option.id}
              onClick={() => {
                setFilter(option.id);
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <p role="status" aria-live="polite" className={shared['muted']}>
        {countText}
      </p>

      {visible.length === 0 ? (
        <p className={styles['empty']}>
          {rows.length === 0
            ? 'No parts are recorded for this product.'
            : 'No part matches this search and filter.'}
        </p>
      ) : (
        <ul className={styles['list']}>
          {visible.map((row) => (
            <LedgerRowItem
              key={row.node.id}
              row={row}
              active={row.node.id === activeNodeId}
              onSelectNode={onSelectNode}
              onOpenEvidence={onOpenEvidence}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

interface LedgerRowItemProps {
  row: LedgerRow;
  active: boolean;
  onSelectNode: (id: string) => void;
  onOpenEvidence: (claimIds: string[], title: string) => void;
}

function LedgerRowItem({
  row,
  active,
  onSelectNode,
  onOpenEvidence,
}: LedgerRowItemProps): JSX.Element {
  const { node, headline } = row;
  return (
    <li className={styles['row']} data-active={active || undefined}>
      <button
        type="button"
        className={styles['select']}
        aria-current={active ? 'true' : undefined}
        onClick={() => {
          onSelectNode(node.id);
        }}
      >
        <span className={styles['number']}>{padNumber(row.number)}</span>
        <span className={styles['body']}>
          <span className={styles['name']}>{node.label}</span>
          {headline !== undefined && (
            <span className={styles['value']}>
              {headline.value}
              {headline.tier === 'probable' && <TierBadge tier="probable" />}
            </span>
          )}
          {row.hero && <span className={styles['hero']}>Hero part</span>}
        </span>
      </button>
      <span className={styles['counts']}>
        <span>{row.counts.cited} cited statements</span>
        <span>{row.counts.probable} probable statements</span>
      </span>
      <button
        type="button"
        className={`${shared['textButton']} ${styles['evidence']}`}
        aria-label={`Open evidence for ${node.label}`}
        onClick={() => {
          onOpenEvidence(row.claimIds, node.label);
        }}
      >
        Evidence
      </button>
      {row.hero && (
        <div className={styles['know']}>
          <KnowledgeBar
            counts={{ cited: row.counts.cited, probable: row.counts.probable, open: row.open }}
          />
        </div>
      )}
    </li>
  );
}

export const Ledger = memo(LedgerView);
