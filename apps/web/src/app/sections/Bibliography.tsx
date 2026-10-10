import { useEffect, useId, useMemo, useState, type JSX } from 'react';

import { formatDay, UNVERIFIED_TAG } from '../../data';
import { safeHref } from '../../features/evidence';

import styles from './Bibliography.module.css';
import {
  BIBLIOGRAPHY_NARROW_PREVIEW_COUNT,
  BIBLIOGRAPHY_PREVIEW_COUNT,
  bibliography,
  type BibliographyEntry,
  type BibliographyGroup,
} from './bibliographyModel';
import { SrOnly } from './Controls';
import { Section } from './Section';

import type { Bundle } from '../../contract/types';

type OpenEvidence = (claimIds: string[], title: string) => void;

/** True below 600 px, where the sources are stacked: the preview is shorter there, to keep the page short. */
const NARROW_QUERY = '(max-width: 599px)';

function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(
    () => typeof window.matchMedia === 'function' && window.matchMedia(NARROW_QUERY).matches,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') {
      return;
    }
    const query = window.matchMedia(NARROW_QUERY);
    const update = (): void => {
      setNarrow(query.matches);
    };
    query.addEventListener('change', update);
    return () => {
      query.removeEventListener('change', update);
    };
  }, []);
  return narrow;
}

function statementsLabel(count: number): string {
  return count === 1 ? '1 statement' : `${count} statements`;
}

/** One source: its title as a link to the page, its publisher and the day it was checked, and the statements that cite it. */
function Entry({
  entry,
  onOpenEvidence,
}: {
  entry: BibliographyEntry;
  onOpenEvidence: OpenEvidence;
}): JSX.Element {
  const { source } = entry;
  const href = safeHref(source.url);
  return (
    <li className={styles['entry']}>
      {/* The title and the statements control share one line, so their text sits on one baseline. */}
      <div className={styles['titleRow']}>
        <p className={styles['title']}>
          {href === null ? (
            <span>{entry.title}</span>
          ) : (
            <a href={href} target="_blank" rel="noreferrer noopener">
              {entry.title}
              <SrOnly> (opens in a new tab)</SrOnly>
            </a>
          )}
        </p>
        <button
          type="button"
          className={styles['cited']}
          disabled={entry.statements === 0}
          onClick={() => {
            onOpenEvidence(entry.claimIds, entry.title);
          }}
          aria-label={`${statementsLabel(entry.statements)} citing ${entry.title}`}
        >
          {statementsLabel(entry.statements)}
        </button>
      </div>
      <div className={styles['meta']}>
        <span>{source.publisher}</span>
        <span>
          Checked on <time dateTime={source.retrieved_at}>{formatDay(source.retrieved_at)}</time>
        </span>
        {entry.unverified && <span className={styles['tag']}>{UNVERIFIED_TAG}</span>}
        {href === null && <span>No public link</span>}
      </div>
    </li>
  );
}

/** One kind of source, with its first few sources and a disclosure for the rest. */
function Group({
  group,
  onOpenEvidence,
}: {
  group: BibliographyGroup;
  onOpenEvidence: OpenEvidence;
}): JSX.Element {
  const headingId = useId();
  const listId = useId();
  const [showAll, setShowAll] = useState(false);
  const narrow = useNarrow();
  const preview = narrow ? BIBLIOGRAPHY_NARROW_PREVIEW_COUNT : BIBLIOGRAPHY_PREVIEW_COUNT;
  const total = group.entries.length;
  const shown = showAll ? group.entries : group.entries.slice(0, preview);
  return (
    <section className={styles['group']} aria-labelledby={headingId}>
      <div className={styles['groupHead']}>
        <h3 id={headingId} className={styles['groupTitle']}>
          {group.label}
        </h3>
        <span className={styles['groupCount']}>{total}</span>
      </div>
      <ol id={listId} className={styles['list']}>
        {shown.map((entry) => (
          <Entry key={entry.source.id} entry={entry} onOpenEvidence={onOpenEvidence} />
        ))}
      </ol>
      {total > preview && (
        <button
          type="button"
          className={styles['disclosure']}
          aria-expanded={showAll}
          aria-controls={listId}
          onClick={() => {
            setShowAll((value) => !value);
          }}
        >
          {showAll ? 'Show fewer' : `Show all ${total} sources`}
        </button>
      )}
    </section>
  );
}

/**
 * Every source in the study, as a bibliography grouped by kind. Each entry links to the page it came
 * from, and its count opens the statements that cite it in the drawer.
 */
export function Bibliography({
  bundle,
  onOpenEvidence,
}: {
  bundle: Bundle;
  onOpenEvidence: OpenEvidence;
}): JSX.Element {
  const groups = useMemo(() => bibliography(bundle), [bundle]);
  return (
    <Section
      id="sources"
      eyebrow="Bibliography"
      title="Sources"
      lede={`${bundle.sources.length} sources, grouped by kind. Each lists the day it was checked and the statements that cite it. A source marked ${UNVERIFIED_TAG} could not be checked again to confirm its quote.`}
    >
      <div className={styles['groups']}>
        {groups.map((group) => (
          <Group key={group.kind} group={group} onOpenEvidence={onOpenEvidence} />
        ))}
      </div>
    </Section>
  );
}
