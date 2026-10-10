import { useId, type ChangeEvent, type JSX } from 'react';

import styles from './CatalogControls.module.css';
import {
  MIN_CATEGORIES_FOR_CHIPS,
  MIN_STUDIES_FOR_SEARCH,
  type CatalogQuery,
  type CategoryCount,
} from './model';

interface CatalogControlsProps {
  query: CatalogQuery;
  categories: readonly CategoryCount[];
  /** The number of studies in the catalog, before any filter. */
  total: number;
  /** The number of studies the query shows. */
  shown: number;
  onChange: (next: Partial<CatalogQuery>, mode: 'push' | 'replace') => void;
  onClear: () => void;
}

/**
 * The controls of the front page. Each appears only when it helps the reader: the category chips when the
 * catalog has two categories or more, the search and the sort from six studies. The result line is polite,
 * so a screen reader hears the new count after a change.
 */
export function CatalogControls({
  query,
  categories,
  total,
  shown,
  onChange,
  onClear,
}: CatalogControlsProps): JSX.Element | null {
  const searchId = useId();
  const sortId = useId();
  const showChips = categories.length >= MIN_CATEGORIES_FOR_CHIPS;
  const showSearch = total >= MIN_STUDIES_FOR_SEARCH;
  const showSort = total >= MIN_STUDIES_FOR_SEARCH;
  const filtered = query.category !== null || query.text.trim() !== '' || query.sort !== 'number';

  if (!showChips && !showSearch && !showSort) {
    return null;
  }

  const onSearch = (event: ChangeEvent<HTMLInputElement>) => {
    onChange({ text: event.target.value }, 'replace');
  };
  const onSort = (event: ChangeEvent<HTMLSelectElement>) => {
    onChange({ sort: event.target.value === 'revised' ? 'revised' : 'number' }, 'push');
  };

  return (
    <div className={styles['controls']}>
      {showChips && (
        <div className={styles['chips']} role="group" aria-label="Filter by category">
          <button
            type="button"
            className={styles['chip']}
            aria-pressed={query.category === null}
            onClick={() => {
              onChange({ category: null }, 'push');
            }}
          >
            All studies <span className={styles['count']}>{total}</span>
          </button>
          {categories.map((category) => (
            <button
              key={category.name}
              type="button"
              className={styles['chip']}
              aria-pressed={query.category === category.name}
              onClick={() => {
                onChange({ category: category.name }, 'push');
              }}
            >
              {category.name} <span className={styles['count']}>{category.count}</span>
            </button>
          ))}
        </div>
      )}

      {(showSearch || showSort) && (
        <div className={styles['tools']}>
          {showSearch && (
            <div className={styles['field']}>
              <label htmlFor={searchId} className={styles['label']}>
                Search the studies
              </label>
              <input
                id={searchId}
                type="search"
                className={styles['input']}
                value={query.text}
                placeholder="Title, category or part"
                autoComplete="off"
                onChange={onSearch}
              />
            </div>
          )}
          {showSort && (
            <div className={styles['field']}>
              <label htmlFor={sortId} className={styles['label']}>
                Sort by
              </label>
              <select id={sortId} className={styles['select']} value={query.sort} onChange={onSort}>
                <option value="number">Field note number</option>
                <option value="revised">Latest revision</option>
              </select>
            </div>
          )}
        </div>
      )}

      <div className={styles['status']}>
        <p role="status" className={styles['count-line']}>
          {filtered || shown !== total
            ? `Showing ${shown} of ${total} ${total === 1 ? 'study' : 'studies'}`
            : ''}
        </p>
        {filtered && shown > 0 && (
          <button type="button" className={styles['clear']} onClick={onClear}>
            Clear filters
          </button>
        )}
      </div>
    </div>
  );
}
