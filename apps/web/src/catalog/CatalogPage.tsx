import { useId, useMemo, useState, type JSX } from 'react';

import { LEGEND_ITEMS } from '../data';
import { LegendSwatch } from '../features/evidence';
import { Disclosure } from '../shell/Disclosure';
import { updateLocation, useLocationHref } from '../shell/navigation';
import { catalogHref } from '../shell/route';

import { CatalogControls } from './CatalogControls';
import styles from './CatalogPage.module.css';
import { CatalogPlate } from './CatalogPlate';
import {
  categoryCounts,
  filterEntries,
  GROUP_PREVIEW,
  groupEntries,
  MIN_CATEGORIES_FOR_CHIPS,
  MIN_STUDIES_FOR_GRID,
  publishedEntries,
  queryHref,
  readQuery,
  type CatalogQuery,
  type StudyGroup,
} from './model';

import type { CatalogEntry } from '../contract/schema';

interface CatalogPageProps {
  entries: readonly CatalogEntry[];
  /** The base path of the deployed site, with a trailing slash. */
  base: string;
}

/** The method, in plain words. Each sentence is a rule the study pages follow. */
const METHOD_POINTS: readonly string[] = [
  'Each study starts from published sources: manufacturers, retailers, government records and industry data.',
  'For each sourced statement, the study records the exact quote, its location in the source, and the date checked.',
];

/** Introduce the core evidence marks; route and purchase details belong to the study that uses them. */
const CATALOG_LEGEND = LEGEND_ITEMS.filter(
  (item) => item.kind === 'cited' || item.kind === 'probable' || item.kind === 'site',
);

/**
 * The front page of the atlas: the masthead, the studies with the controls that help at their number, the
 * legend, and the method. The filters and the order are in the address, so a filtered view can be shared,
 * and Back returns to the view before.
 */
export function CatalogPage({ entries, base }: CatalogPageProps): JSX.Element {
  const href = useLocationHref();
  const search = useMemo(() => new URL(href).search, [href]);
  const published = useMemo(() => publishedEntries(entries), [entries]);
  const categories = useMemo(() => categoryCounts(published), [published]);
  const query = readQuery(
    search,
    categories.map((category) => category.name),
  );
  const { category, text, sort } = query;
  const visible = useMemo(
    () => filterEntries(published, { category, text, sort }),
    [published, category, text, sort],
  );
  const groups = useMemo(() => groupEntries(visible), [visible]);
  const grouped = categories.length >= MIN_CATEGORIES_FOR_CHIPS;
  const featured = visible.length < MIN_STUDIES_FOR_GRID;
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const path = catalogHref(base);
  const studiesHeading = useId();
  const keyHeading = useId();
  const change = (next: Partial<CatalogQuery>, mode: 'push' | 'replace') => {
    updateLocation(queryHref(path, search, { ...query, ...next }), mode);
  };
  const clear = () => {
    updateLocation(path, 'push');
  };
  const toggle = (name: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  };

  return (
    <main id="main" tabIndex={-1} className={styles['page']}>
      <header className={styles['masthead']}>
        <p className={styles['kicker']}>The evidence behind everyday objects</p>
        <h1 className={styles['title']}>Object studies</h1>
        <p className={styles['statement']}>
          Follow one object through its makers, materials and evidence.
        </p>
      </header>

      <section className={styles['studies']} aria-labelledby={studiesHeading}>
        <div className={styles['sectionHead']}>
          <h2 id={studiesHeading} className={styles['sectionLabel']}>
            Studies
          </h2>
          <p className={styles['sectionCount']}>
            {published.length} {published.length === 1 ? 'study' : 'studies'}
          </p>
        </div>

        <CatalogControls
          query={query}
          categories={categories}
          total={published.length}
          shown={visible.length}
          onChange={change}
          onClear={clear}
        />

        {published.length === 0 ? (
          <p className={styles['empty']}>No studies have been published yet.</p>
        ) : visible.length === 0 ? (
          <div className={styles['empty']}>
            <p>No studies match these filters.</p>
            <button type="button" className={styles['action']} onClick={clear}>
              Clear filters
            </button>
          </div>
        ) : (
          groups.map((group) => (
            <StudyList
              key={group.name}
              group={group}
              grouped={grouped}
              featured={featured}
              base={base}
              expanded={expanded.has(group.name)}
              onToggle={() => {
                toggle(group.name);
              }}
            />
          ))
        )}
      </section>

      <Disclosure id="method" title="About the atlas">
        <section className={styles['key']} aria-labelledby={keyHeading}>
          <h3 id={keyHeading} className={styles['sectionLabel']}>
            How to read a study
          </h3>
          <ul className={styles['keyList']}>
            {CATALOG_LEGEND.map((item) => (
              <li key={item.kind} className={styles['keyItem']}>
                <LegendSwatch kind={item.kind} />
                <span>
                  <strong className={styles['keyTerm']}>{item.term}:</strong> {item.meaning}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className={styles['method']} aria-label="How the studies are made">
          <div className={styles['methodHead']}>
            <h3 className={styles['methodTitle']}>How the studies are made</h3>
          </div>
          <ol className={styles['methodList']}>
            {METHOD_POINTS.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ol>
        </section>
      </Disclosure>
    </main>
  );
}

interface StudyListProps {
  group: StudyGroup;
  grouped: boolean;
  featured: boolean;
  base: string;
  expanded: boolean;
  onToggle: () => void;
}

/**
 * One category's studies. A group shows its first six, and "Show all" opens the rest. The plates past the
 * first six are not in the page until then.
 */
function StudyList({
  group,
  grouped,
  featured,
  base,
  expanded,
  onToggle,
}: StudyListProps): JSX.Element {
  const headingId = useId();
  const total = group.entries.length;
  const shown = expanded ? group.entries : group.entries.slice(0, GROUP_PREVIEW);
  const list = featured ? styles['featuredList'] : styles['grid'];
  const plates = (
    <>
      <ol className={list}>
        {shown.map((entry) => (
          <li key={entry.id}>
            <CatalogPlate
              entry={entry}
              base={base}
              featured={featured}
              headingLevel={grouped ? 4 : 3}
            />
          </li>
        ))}
      </ol>
      {total > GROUP_PREVIEW && (
        <button
          type="button"
          className={styles['action']}
          aria-expanded={expanded}
          onClick={onToggle}
        >
          {expanded ? 'Show fewer' : `Show all ${total} studies`}
          {!expanded && <span className="sr-only"> in {group.name}</span>}
        </button>
      )}
    </>
  );
  if (!grouped) {
    return <div className={styles['group']}>{plates}</div>;
  }
  return (
    <section className={styles['group']} aria-labelledby={headingId}>
      <div className={styles['groupHead']}>
        <h3 id={headingId} className={styles['groupTitle']}>
          {group.name}
        </h3>
        <p className={styles['groupCount']}>
          {total} {total === 1 ? 'study' : 'studies'}
        </p>
      </div>
      {plates}
    </section>
  );
}
