import { useId, type JSX } from 'react';

import { formatDay } from '../data';
import { InternalLink } from '../shell/InternalLink';
import { itemHref } from '../shell/route';

import styles from './CatalogPlate.module.css';
import { fieldNote, revisedOf, summaryOf, viewBoxOf } from './model';

import type { CatalogEntry } from '../contract/schema';

interface CatalogPlateProps {
  entry: CatalogEntry;
  /** The base path of the deployed site, with a trailing slash. */
  base: string;
  /** A large plate, for a short list. */
  featured?: boolean;
  /** The heading level of the title: a group heading sits above the plates, so they are one level lower. */
  headingLevel?: 3 | 4;
}

/** The three parts a plate names in its chips, at most. */
const CHIP_LIMIT = 3;

/**
 * One study of the catalog, as a plate: its drawing, the eyebrow, the title, the summary, the counts, the
 * parts in depth and the revision date. The title is the one link, and the whole plate is its target (the
 * link is stretched over it). Its accessible name is "Read the study: {title}"; the summary and the counts
 * are its description. The drawing is decoration: the plate's text names the study.
 */
export function CatalogPlate({
  entry,
  base,
  featured = false,
  headingLevel = 3,
}: CatalogPlateProps): JSX.Element {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const summaryId = `${id}-summary`;
  const countsId = `${id}-counts`;
  const root = base.endsWith('/') ? base : `${base}/`;
  const [width, height] = viewBoxOf(entry);
  const note = fieldNote(entry);
  const eyebrow = [note, entry.category].filter(
    (part): part is string => part !== undefined && part !== null,
  );
  const revised = revisedOf(entry);
  const { counts } = entry;
  const Heading = headingLevel === 3 ? 'h3' : 'h4';
  const plateClass = featured ? `${styles['plate']} ${styles['featured']}` : styles['plate'];

  return (
    <article className={plateClass}>
      <div className={styles['media']}>
        <img
          className={styles['drawing']}
          src={`${root}products/${entry.illustration_path}`}
          width={width}
          height={height}
          alt=""
          loading="lazy"
          decoding="async"
        />
      </div>

      <div className={styles['body']}>
        {eyebrow.length > 0 && <p className={styles['eyebrow']}>{eyebrow.join(' · ')}</p>}
        <Heading className={styles['title']}>
          <InternalLink
            className={styles['link']}
            href={itemHref(base, entry.id)}
            aria-describedby={`${summaryId} ${countsId}`}
          >
            <span className="sr-only">Read the study:</span> {entry.title}
          </InternalLink>
        </Heading>
        <p id={summaryId} className={styles['summary']}>
          {summaryOf(entry)}
        </p>
        <p id={countsId} className={styles['counts']}>
          {counts.parts} parts · {counts.sources} sources · {counts.open_questions} open questions
        </p>
        {entry.hero_labels.length > 0 && (
          <ul className={styles['chips']} aria-label="Parts in depth">
            {entry.hero_labels.slice(0, CHIP_LIMIT).map((label) => (
              <li key={label} className={styles['chip']}>
                {label}
              </li>
            ))}
          </ul>
        )}
        <p className={styles['dates']}>
          Revised <time dateTime={revised}>{formatDay(revised)}</time>
        </p>
      </div>
    </article>
  );
}
