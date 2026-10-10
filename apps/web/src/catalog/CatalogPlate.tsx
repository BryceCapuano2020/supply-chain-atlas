import { useId, useRef, type JSX } from 'react';

import { formatDay } from '../data';
import { InternalLink } from '../shell/InternalLink';
import { itemHref } from '../shell/route';

import styles from './CatalogPlate.module.css';
import { numberPlate, revisedOf, summaryOf } from './model';
import { useInlineSvg } from './useInlineSvg';

import type { CatalogEntry } from '../contract/schema';

interface CatalogPlateProps {
  entry: CatalogEntry;
  base: string;
}

/** The URL of an entry's illustration, under the base path. */
function illustrationUrl(base: string, entry: CatalogEntry): string {
  const root = base.endsWith('/') ? base : `${base}/`;
  return `${root}products/${entry.illustration_path}`;
}

/**
 * One entry of the catalog, as a ruled row. The whole row is the link. Its accessible name is the title,
 * so a screen reader hears the item's name and not every figure in the row.
 */
export function CatalogPlate({ entry, base }: CatalogPlateProps): JSX.Element {
  const titleId = `plate-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const host = useRef<HTMLDivElement>(null);
  useInlineSvg(illustrationUrl(base, entry), host);
  const { counts } = entry;
  const number = numberPlate(entry);
  const revised = revisedOf(entry);

  return (
    <InternalLink
      href={itemHref(base, entry.id)}
      className={styles['row']}
      aria-labelledby={titleId}
    >
      <p className={styles['number']}>
        {number !== null && (
          <>
            <span className={styles['numberLabel']}>No.</span> {number}
          </>
        )}
      </p>

      <div className={styles['body']}>
        {entry.category !== undefined && <p className={styles['category']}>{entry.category}</p>}
        <h2 id={titleId} className={styles['title']}>
          {entry.title}
        </h2>
        <p className={styles['subtitle']}>{entry.subtitle}</p>
        <p className={styles['summary']}>{summaryOf(entry)}</p>

        <ul className={styles['counts']} aria-label="Counts">
          <li>
            <span className={styles['figure']}>{counts.parts}</span> parts
          </li>
          <li>
            <span className={styles['figure']}>{counts.sources}</span> sources
          </li>
          <li>
            <span className={styles['figure']}>{counts.cited}</span> cited
          </li>
          <li>
            <span className={styles['figure']}>{counts.probable}</span> probable
          </li>
          <li>
            <span className={styles['figure']}>{counts.open_questions}</span> open questions
          </li>
        </ul>

        <p className={styles['dates']}>
          Researched <time dateTime={entry.researched_at}>{formatDay(entry.researched_at)}</time>
          <span aria-hidden="true"> · </span>
          Revised <time dateTime={revised}>{formatDay(revised)}</time>
        </p>

        {entry.hero_labels.length > 0 && (
          <ul className={styles['labels']} aria-label="Parts traced">
            {entry.hero_labels.map((label) => (
              <li key={label}>{label}</li>
            ))}
          </ul>
        )}
      </div>

      <figure className={styles['plate']} aria-hidden="true">
        <div ref={host} className={styles['drawing']} />
      </figure>

      <span className={styles['action']} aria-hidden="true">
        Read the study
      </span>
    </InternalLink>
  );
}
