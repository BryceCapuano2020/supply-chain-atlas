import { useId, useMemo, useState, type JSX } from 'react';

import { padNumber, type TierCounts } from '../../data';

import {
  DEFAULT_PART_SORT,
  filterParts,
  partFiltersForRows,
  partRows,
  sortParts,
  type PartFilter,
  type PartRow,
  type PartSort,
  type PartSortKey,
} from './parts';
import styles from './PartsTable.module.css';
import { Section } from './Section';

import type { Bundle } from '../../contract/types';

type OpenEvidence = (claimIds: string[], title: string) => void;

/** Statement counts describe the bibliography; they are never confidence scores. */
export function evidenceText(counts: TierCounts): string {
  return counts.cited + counts.probable === 0
    ? 'None recorded'
    : `${counts.cited + counts.probable} statements`;
}

const SORT_OPTIONS: readonly {
  value: string;
  key: PartSortKey;
  direction: PartSort['direction'];
  label: string;
}[] = [
  {
    value: 'number-ascending',
    key: 'number',
    direction: 'ascending',
    label: 'Part number, lowest first',
  },
  {
    value: 'number-descending',
    key: 'number',
    direction: 'descending',
    label: 'Part number, highest first',
  },
  { value: 'label-ascending', key: 'label', direction: 'ascending', label: 'Part name, A to Z' },
  { value: 'label-descending', key: 'label', direction: 'descending', label: 'Part name, Z to A' },
  {
    value: 'open-descending',
    key: 'open',
    direction: 'descending',
    label: 'Open questions, most first',
  },
  {
    value: 'open-ascending',
    key: 'open',
    direction: 'ascending',
    label: 'Open questions, fewest first',
  },
];

interface PartsTableProps {
  bundle: Bundle;
  /** The part whose dossier is open. */
  activeNodeId: string | null;
  onSelectPart: (nodeId: string) => void;
  onOpenEvidence: OpenEvidence;
}

/**
 * A compact part index. Search remains immediate; optional filters and sorting sit under Refine.
 */
export function PartsTable({ bundle, activeNodeId, onSelectPart }: PartsTableProps): JSX.Element {
  const rows = useMemo(() => partRows(bundle), [bundle]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<PartFilter>('all');
  const [sort, setSort] = useState<PartSort>(DEFAULT_PART_SORT);
  const visible = useMemo(
    () => sortParts(filterParts(rows, query, filter), sort),
    [rows, query, filter, sort],
  );
  const filters = useMemo(() => partFiltersForRows(rows), [rows]);
  const searchId = useId();
  const sortId = useId();
  return (
    <Section
      id="parts"
      eyebrow="Index"
      title="Parts"
      regionLabel="Parts"
      lede="Choose a part to read its listed model and research notes."
    >
      <div className={styles['toolbar']}>
        <div className={styles['search']}>
          <label htmlFor={searchId} className={styles['label']}>
            Search parts
          </label>
          <input
            id={searchId}
            type="search"
            className={styles['input']}
            value={query}
            placeholder="Part, value or maker"
            autoComplete="off"
            onChange={(event) => {
              setQuery(event.target.value);
            }}
          />
        </div>
        <p className={styles['count']} role="status">
          {visible.length} of {rows.length} parts
        </p>
        <details className={styles['refine']}>
          <summary>Refine</summary>
          <div className={styles['refineBody']}>
            <div className={styles['filters']} role="group" aria-label="Show parts">
              {filters.map((option) => (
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
            <div className={styles['sortBar']}>
              <label htmlFor={sortId} className={styles['label']}>
                Sort by
              </label>
              <select
                id={sortId}
                className={styles['select']}
                value={`${sort.key}-${sort.direction}`}
                onChange={(event) => {
                  const option = SORT_OPTIONS.find((item) => item.value === event.target.value);
                  if (option !== undefined) {
                    setSort({ key: option.key, direction: option.direction });
                  }
                }}
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </details>
      </div>

      {visible.length === 0 ? (
        <div className={styles['empty']}>
          <p>No part matches this search and filter.</p>
          <button
            type="button"
            className={styles['chip']}
            onClick={() => {
              setQuery('');
              setFilter('all');
            }}
          >
            Clear search and filters
          </button>
        </div>
      ) : (
        <>
          <div className={styles['wide']}>
            <table className={styles['table']}>
              <caption className={styles['caption']}>Parts and their listed models</caption>
              <thead>
                <tr>
                  <th scope="col">No.</th>
                  <th scope="col">Part</th>
                  <th scope="col">Listed as</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <PartTableRow
                    key={row.id}
                    row={row}
                    active={row.id === activeNodeId}
                    onSelectPart={onSelectPart}
                  />
                ))}
              </tbody>
            </table>
          </div>

          <ol className={styles['list']}>
            {visible.map((row) => (
              <li key={row.id} className={styles['item']}>
                <div className={styles['itemHead']}>
                  <span className={styles['itemNumber']}>{padNumber(row.number)}</span>
                  <PartButton
                    row={row}
                    active={row.id === activeNodeId}
                    onSelectPart={onSelectPart}
                  />
                </div>
                <p className={styles['listed']}>{row.listedAs ?? 'No listed model'}</p>
              </li>
            ))}
          </ol>
        </>
      )}
    </Section>
  );
}

function PartButton({
  row,
  active,
  onSelectPart,
}: {
  row: PartRow;
  active: boolean;
  onSelectPart: (nodeId: string) => void;
}): JSX.Element {
  return (
    <button
      type="button"
      className={styles['partButton']}
      aria-current={active ? 'true' : undefined}
      onClick={() => {
        onSelectPart(row.id);
      }}
    >
      {row.label}
      {row.hero && (
        <>
          {' '}
          <span className={styles['traced']}>in depth</span>
        </>
      )}
    </button>
  );
}

function PartTableRow({
  row,
  active,
  onSelectPart,
}: {
  row: PartRow;
  active: boolean;
  onSelectPart: (nodeId: string) => void;
}): JSX.Element {
  return (
    <tr className={active ? styles['activeRow'] : undefined}>
      <td className={styles['num']}>{padNumber(row.number)}</td>
      <th scope="row" className={styles['partCell']}>
        <PartButton row={row} active={active} onSelectPart={onSelectPart} />
      </th>
      <td>{row.listedAs ?? <span className={styles['muted']}>No listed model</span>}</td>
    </tr>
  );
}
