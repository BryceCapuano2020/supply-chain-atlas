import { useState, type JSX } from 'react';

import styles from './StageUnknown.module.css';

/** The number of open questions the plate lists before its "all" control. */
const PREVIEW_COUNT = 3;

export interface StageUnknownProps {
  kicker: string;
  /** The large statement, generated from the bundle. */
  statement: string;
  /** The quiet line in the plate's body: what is missing, and that nothing is drawn. */
  note: string;
  questions: readonly string[];
}

/**
 * The plate for a step that nothing can be located or diagrammed for: a typographic statement of
 * the gap, a quiet line that says nothing is drawn, and the open questions behind it as a ruled list.
 * The list shows three, and a button opens the rest, so the plate never holds an empty figure. The
 * content sits in the middle of the plate.
 */
export function StageUnknown({
  kicker,
  statement,
  note,
  questions,
}: StageUnknownProps): JSX.Element {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? questions : questions.slice(0, PREVIEW_COUNT);
  return (
    <div className={styles['plate']}>
      <p className={styles['kicker']}>{kicker}</p>
      <p className={styles['statement']}>{statement}</p>
      <p className={styles['note']}>{note}</p>
      {questions.length === 0 ? (
        <p className={styles['none']}>No open question is filed under this part.</p>
      ) : (
        <div className={styles['questions']}>
          <p className={styles['kicker']}>
            Open {questions.length === 1 ? 'question' : 'questions'}
          </p>
          <ol className={styles['list']}>
            {shown.map((question, index) => (
              <li key={`${index}-${question}`} className={styles['item']}>
                <span className={styles['number']}>Q{index + 1}</span>
                <span className={styles['text']}>{question}</span>
              </li>
            ))}
          </ol>
          {questions.length > PREVIEW_COUNT && (
            <button
              type="button"
              className={styles['toggle']}
              aria-expanded={expanded}
              onClick={() => {
                setExpanded((value) => !value);
              }}
            >
              {expanded ? 'Show fewer questions' : `All ${questions.length} open questions`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
