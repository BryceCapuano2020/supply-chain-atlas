import { useId, useMemo, useState, type JSX } from 'react';

import { padNumber, type TierCounts } from '../../data';

import { EvidenceButton, SrOnly } from './Controls';
import {
  DEFAULT_PART_SORT,
  filterParts,
  makerCell,
  nextPartSort,
  PART_FILTERS,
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

function Coverage({ row }: { row: PartRow }): JSX.Element {
  return (
    <dl className={styles['coverage']}>
      <div>
        <dt>Factory</dt>
        <dd>{row.factory}</dd>
      </div>
      <div>
        <dt>Materials</dt>
        <dd>{row.materials}</dd>
      </div>
    </dl>
  );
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

function SortHead({
  sort,
  sortKey,
  label,
  onSort,
}: {
  sort: PartSort;
  sortKey: PartSortKey;
  label: string;
  onSort: (key: PartSortKey) => void;
}): JSX.Element {
  const active = sort.key === sortKey;
  const ariaSort = active ? sort.direction : 'none';
  return (
    <th scope="col" aria-sort={ariaSort} className={styles['sortHead']}>
      <button
        type="button"
        className={styles['sortButton']}
        onClick={() => {
          onSort(sortKey);
        }}
      >
        {label}
        <span aria-hidden="true" className={styles['arrow']}>
          {active ? (sort.direction === 'ascending' ? '↑' : '↓') : ''}
        </span>
        {active && (
          <SrOnly>
            , sorted {sort.direction === 'ascending' ? 'lowest or A first' : 'highest or Z first'}
          </SrOnly>
        )}
      </button>
    </th>
  );
}

interface PartsTableProps {
  bundle: Bundle;
  /** The part whose dossier is open. */
  activeNodeId: string | null;
  onSelectPart: (nodeId: string) => void;
  onOpenEvidence: OpenEvidence;
}

/**
 * The parts of the study as a table: the number, the part, the value it is listed as, its named maker,
 * the split of its evidence, its open questions, and the evidence button. Rows can be filtered, searched
 * and sorted. Choosing a part opens its dossier above.
 */
export function PartsTable({
  bundle,
  activeNodeId,
  onSelectPart,
  onOpenEvidence,
}: PartsTableProps): JSX.Element {
  const rows = useMemo(() => partRows(bundle), [bundle]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<PartFilter>('all');
  const [sort, setSort] = useState<PartSort>(DEFAULT_PART_SORT);
  const visible = useMemo(
    () => sortParts(filterParts(rows, query, filter), sort),
    [rows, query, filter, sort],
  );
  const searchId = useId();
  const sortId = useId();
  const sortBy = (key: PartSortKey): void => {
    setSort(nextPartSort(sort, key));
  };

  return (
    <Section
      id="parts"
      eyebrow="Index"
      title="Parts"
      regionLabel="Parts"
      lede="Published specifications and research coverage for every part. Choose a part to read its details."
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
        <div className={styles['filters']} role="group" aria-label="Show parts">
          {PART_FILTERS.map((option) => (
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
        <p className={styles['count']} role="status">
          Showing {visible.length} of {rows.length} {rows.length === 1 ? 'part' : 'parts'}
        </p>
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
              <caption className={styles['caption']}>
                Parts, with the value each listing gives, the maker a source names, and its evidence
              </caption>
              <thead>
                <tr>
                  <SortHead sort={sort} sortKey="number" label="No." onSort={sortBy} />
                  <SortHead sort={sort} sortKey="label" label="Part" onSort={sortBy} />
                  <th scope="col">Listed as</th>
                  <th scope="col">Brand / manufacturer</th>
                  <th scope="col">Research coverage</th>
                  <SortHead sort={sort} sortKey="open" label="Open questions" onSort={sortBy} />
                  <th scope="col">
                    <SrOnly>Open evidence</SrOnly>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <PartTableRow
                    key={row.id}
                    row={row}
                    active={row.id === activeNodeId}
                    onSelectPart={onSelectPart}
                    onOpenEvidence={onOpenEvidence}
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
                <dl className={styles['facts']}>
                  <div>
                    <dt>Listed as</dt>
                    <dd>{row.listedAs ?? 'No value listed'}</dd>
                  </div>
                  <div>
                    <dt>Brand / manufacturer</dt>
                    <dd>{makerCell(row).text}</dd>
                  </div>
                </dl>
                <div className={styles['itemFoot']}>
                  <Coverage row={row} />
                  <span className={styles['itemOpen']}>
                    {row.open === 0
                      ? 'Questions: none recorded'
                      : `${row.open} open ${row.open === 1 ? 'question' : 'questions'}`}
                  </span>
                  <EvidenceButton
                    name={`View evidence for ${row.label}`}
                    disabled={row.claimIds.length === 0}
                    onClick={() => {
                      onOpenEvidence(row.claimIds, row.label);
                    }}
                  >
                    View evidence
                  </EvidenceButton>
                </div>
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
  onOpenEvidence,
}: {
  row: PartRow;
  active: boolean;
  onSelectPart: (nodeId: string) => void;
  onOpenEvidence: OpenEvidence;
}): JSX.Element {
  const maker = makerCell(row);
  return (
    <tr className={active ? styles['activeRow'] : undefined}>
      <td className={styles['num']}>{padNumber(row.number)}</td>
      <th scope="row" className={styles['partCell']}>
        <PartButton row={row} active={active} onSelectPart={onSelectPart} />
      </th>
      <td>{row.listedAs ?? <span className={styles['muted']}>No value listed</span>}</td>
      <td>{maker.named ? maker.text : <span className={styles['muted']}>{maker.text}</span>}</td>
      <td>
        <Coverage row={row} />
      </td>
      <td className={styles['num']}>{row.open === 0 ? 'None recorded' : row.open}</td>
      <td>
        <EvidenceButton
          name={`View evidence for ${row.label}`}
          disabled={row.claimIds.length === 0}
          onClick={() => {
            onOpenEvidence(row.claimIds, row.label);
          }}
        >
          View evidence
        </EvidenceButton>
      </td>
    </tr>
  );
}
