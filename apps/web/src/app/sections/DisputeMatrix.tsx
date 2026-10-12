import { type JSX } from 'react';

import { SCOPE_LABEL } from '../../data';
import { Disclosure } from '../../shell/Disclosure';

import { SrOnly } from './Controls';
import styles from './DisputeMatrix.module.css';
import {
  cellsForColumn,
  disputeScopeLabel,
  type DisputeCell,
  type DisputeMatrix,
  type DisputeRow,
} from './disputes';

type OpenEvidence = (claimIds: string[], title: string) => void;

/** A predicate in words: "listed_model" reads "Listed model". */
export function propertyLabel(predicate: string): string {
  const words = predicate.replace(/_/g, ' ').trim();
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

/** The value a source gives, as an evidence button. Its name says the part, the property and the source. */
function ValueCell({
  cell,
  partLabel,
  onOpenEvidence,
}: {
  cell: DisputeCell;
  partLabel: string;
  onOpenEvidence: OpenEvidence;
}): JSX.Element {
  const source = cell.publisher ?? 'No source recorded';
  const property = propertyLabel(cell.claim.predicate).toLowerCase();
  return (
    <span className={styles['valueEntry']}>
      <button
        type="button"
        className={styles['valueButton']}
        name={`View evidence: ${partLabel}, ${property}, ${source}`}
        aria-label={`View evidence: ${partLabel}, ${property}, ${source}`}
        onClick={() => {
          onOpenEvidence([cell.claim.id], source);
        }}
      >
        {cell.value}
      </button>
      <span className={styles['scope']}>Applies to: {SCOPE_LABEL[cell.claim.scope]}</span>
    </span>
  );
}

/** A source that says nothing about the part: a dash, and the meaning for a screen reader. */
function Silent(): JSX.Element {
  return (
    <span className={styles['silent']}>
      <span aria-hidden="true">—</span>
      <SrOnly>Not stated by this source</SrOnly>
    </span>
  );
}

/** Statements from sources beyond the matrix columns, kept with the part they describe. */
function Overflow({
  row,
  onOpenEvidence,
}: {
  row: DisputeRow;
  onOpenEvidence: OpenEvidence;
}): JSX.Element | null {
  if (row.overflow.length === 0) {
    return null;
  }
  return (
    <ul className={styles['overflow']} aria-label={`More sources on ${row.label}`}>
      {row.overflow.map((cell) => (
        <li key={cell.claim.id}>
          <ValueCell cell={cell} partLabel={row.label} onOpenEvidence={onOpenEvidence} />
          <span className={styles['overflowSource']}>{cell.publisher ?? 'No source'}</span>
        </li>
      ))}
    </ul>
  );
}

interface DisputeMatrixProps {
  matrix: DisputeMatrix;
  /** The part whose dossier is open, marked in the matrix. */
  activeNodeId: string | null;
  onSelectPart: (nodeId: string) => void;
  onOpenEvidence: OpenEvidence;
}

/**
 * Where the sources disagree: one row per part and property, one column per source, and each value an
 * evidence button. A dash is a source that says nothing. The status says in words what is unresolved.
 */
export function DisputeMatrixSection({
  matrix,
  activeNodeId,
  onSelectPart,
  onOpenEvidence,
}: DisputeMatrixProps): JSX.Element {
  const { columns, rows } = matrix;
  return (
    <Disclosure id="disagreements" title="Build differences">
      <p className={styles['intro']}>
        Compare published values with their source and build scope. Other-unit values and company
        context are labeled separately.
      </p>
      {rows.length === 0 ? (
        <p className={styles['empty']}>No differing published values are recorded.</p>
      ) : (
        <>
          <div className={styles['wide']}>
            <table className={styles['table']}>
              <caption className={styles['caption']}>
                Different published values, with their applicability and source
              </caption>
              <thead>
                <tr>
                  <th scope="col" className={styles['partHead']}>
                    Part
                  </th>
                  {columns.map((column) => (
                    <th scope="col" key={column.sourceId} className={styles['sourceHead']}>
                      <span className={styles['publisher']}>{column.publisher}</span>
                      <span className={styles['document']}>{column.document}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key} className={styles['row']}>
                    <th scope="row" className={styles['partCell']}>
                      <button
                        type="button"
                        className={styles['partButton']}
                        aria-current={row.subjectId === activeNodeId ? 'true' : undefined}
                        onClick={() => {
                          onSelectPart(row.subjectId);
                        }}
                      >
                        {row.label}
                      </button>
                      <span className={styles['property']}>{propertyLabel(row.predicate)}</span>
                      {row.comparison !== 'same-build' && (
                        <span className={styles['scope']}>{disputeScopeLabel(row)}</span>
                      )}
                      <Overflow row={row} onOpenEvidence={onOpenEvidence} />
                    </th>
                    {columns.map((column) => {
                      const cells = cellsForColumn(row, column.sourceId);
                      return (
                        <td key={column.sourceId} className={styles['valueCell']}>
                          {cells.length === 0 ? (
                            <Silent />
                          ) : (
                            <div className={styles['values']}>
                              {cells.map((cell) => (
                                <ValueCell
                                  key={cell.claim.id}
                                  cell={cell}
                                  partLabel={row.label}
                                  onOpenEvidence={onOpenEvidence}
                                />
                              ))}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ol className={styles['list']}>
            {rows.map((row) => (
              <li key={row.key} className={styles['item']}>
                <div className={styles['itemHead']}>
                  <button
                    type="button"
                    className={styles['partButton']}
                    aria-current={row.subjectId === activeNodeId ? 'true' : undefined}
                    onClick={() => {
                      onSelectPart(row.subjectId);
                    }}
                  >
                    {row.label}
                  </button>
                  <span className={styles['property']}>{propertyLabel(row.predicate)}</span>
                  {row.comparison !== 'same-build' && (
                    <span className={styles['scope']}>{disputeScopeLabel(row)}</span>
                  )}
                </div>
                <dl className={styles['pairs']} aria-label={`Source values for ${row.label}`}>
                  {[
                    ...columns.flatMap((column) => cellsForColumn(row, column.sourceId)),
                    ...row.overflow,
                  ].map((cell) => (
                    <div key={cell.claim.id} className={styles['pair']}>
                      <dt>
                        {cell.publisher ?? 'No source recorded'}
                        {cell.document !== null && (
                          <span className={styles['document']}>{cell.document}</span>
                        )}
                      </dt>
                      <dd>
                        <ValueCell
                          cell={cell}
                          partLabel={row.label}
                          onOpenEvidence={onOpenEvidence}
                        />
                      </dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ol>
        </>
      )}
    </Disclosure>
  );
}
