import { type JSX } from 'react';

import { EvidenceButton, SrOnly } from './Controls';
import styles from './DisputeMatrix.module.css';
import { cellsForColumn, type DisputeCell, type DisputeMatrix, type DisputeRow } from './disputes';
import { Section } from './Section';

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
    <EvidenceButton
      name={`View evidence: the ${partLabel}'s ${property} in ${source}`}
      onClick={() => {
        onOpenEvidence([cell.claim.id], source);
      }}
    >
      {cell.value}
    </EvidenceButton>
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

/** The statements of an overflow source, beyond the matrix's columns, listed in the status cell. */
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
    <Section
      id="disagreements"
      eyebrow="Disagreements"
      title="Where the sources disagree"
      lede="Each row is a part and a property that two or more sources state differently. Each value is that source's own. Nothing is settled here, and a dash means the source does not state it."
    >
      {rows.length === 0 ? (
        <p className={styles['empty']}>No two sources disagree in this study.</p>
      ) : (
        <>
          <div className={styles['wide']}>
            <table className={styles['table']}>
              <caption className={styles['caption']}>
                Values by source for each part on which the sources disagree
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
                  <th scope="col" className={styles['statusHead']}>
                    Status
                  </th>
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
                    <td className={styles['statusCell']}>
                      <span className={styles['status']}>{row.status}</span>
                      <Overflow row={row} onOpenEvidence={onOpenEvidence} />
                    </td>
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
                </div>
                <p className={styles['status']}>{row.status}</p>
                <dl className={styles['pairs']}>
                  {row.cells.map((cell) => (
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
    </Section>
  );
}
