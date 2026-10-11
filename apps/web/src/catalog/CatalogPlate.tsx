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

/** Keep the plate compact, and state how many further parts are researched. */
const CHIP_LIMIT = 4;

/**
 * One study of the catalog, as a plate: its drawing, the eyebrow, the title, the summary, the counts, the
 * parts in depth and the revision date. One link covers the whole plate; its accessible name matches the
 * visible Explore action. The summary and counts are its description. The drawing is decoration.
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
            aria-label={`Explore ${entry.title}`}
            aria-describedby={`${summaryId} ${countsId}`}
          >
            {entry.title}
          </InternalLink>
        </Heading>
        <p id={summaryId} className={styles['summary']}>
          {summaryOf(entry)}
        </p>
        {featured && (
          <span className={styles['cta']} aria-hidden="true">
            Explore {entry.title} <span className={styles['arrow']}>→</span>
          </span>
        )}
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
            {entry.hero_labels.length > CHIP_LIMIT && (
              <li className={styles['chip']}>+{entry.hero_labels.length - CHIP_LIMIT} more</li>
            )}
          </ul>
        )}
        <p className={styles['dates']}>
          Revised <time dateTime={revised}>{formatDay(revised)}</time>
        </p>
      </div>
    </article>
  );
}
