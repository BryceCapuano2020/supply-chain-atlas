import { useMemo, type JSX } from 'react';

import { formatDay, LEGEND_ITEMS } from '../data';
import { LegendSwatch } from '../features/evidence';
import { InternalLink } from '../shell/InternalLink';
import { itemHref } from '../shell/route';

import styles from './CatalogPage.module.css';
import { CatalogPlate } from './CatalogPlate';
import { publishedEntries, revisedOf } from './model';

import type { CatalogEntry } from '../contract/schema';

interface CatalogPageProps {
  entries: readonly CatalogEntry[];
  /** The base path of the deployed site, with a trailing slash. */
  base: string;
}

/** The method, in plain words. Each sentence is a rule the study pages follow. */
const METHOD_POINTS: readonly string[] = [
  'Each study starts from published sources: manufacturers, retailers, government records and industry data.',
  'Every line on a study is backed by a statement. Each statement quotes its source, names where the quote sits, and records the day that page was captured.',
  'A cited statement is one a source makes about the object or its makers. A probable statement is typical for the industry and is labelled as not confirmed for the object.',
  "A company's sites are shown as candidates. A site is named as the maker of a part only when a source says so. What no source could establish is listed as an open question, not filled in.",
];

/** The front page of the atlas: the masthead, how to read an entry, the entries in order, and the method. */
export function CatalogPage({ entries, base }: CatalogPageProps): JSX.Element {
  const published = useMemo(() => publishedEntries(entries), [entries]);
  const totalParts = published.reduce((sum, entry) => sum + entry.counts.parts, 0);
  const latest = published.reduce<string | null>((newest, entry) => {
    const revised = revisedOf(entry);
    return newest === null || revised > newest ? revised : newest;
  }, null);
  const first = published[0];

  return (
    <main id="main" tabIndex={-1} className={styles['page']}>
      <header className={styles['masthead']}>
        <p className={styles['kicker']}>Catalog of object studies</p>
        <h1 className={styles['title']}>Supply Chain Atlas</h1>
        <p className={styles['statement']}>
          Each study traces where the parts of one everyday object come from, with the evidence for
          every line and a record of what no source could establish.
        </p>
        <dl className={styles['facts']}>
          <div>
            <dt>Studies</dt>
            <dd>{published.length}</dd>
          </div>
          <div>
            <dt>Parts traced</dt>
            <dd>{totalParts}</dd>
          </div>
          <div>
            <dt>Latest revision</dt>
            <dd>{latest === null ? 'None yet' : formatDay(latest)}</dd>
          </div>
        </dl>
      </header>

      <section className={styles['key']} aria-labelledby="key-heading">
        <h2 id="key-heading" className={styles['sectionLabel']}>
          How to read an entry
        </h2>
        <ul className={styles['keyList']}>
          {LEGEND_ITEMS.map((item) => (
            <li key={item.kind} className={styles['keyItem']}>
              <LegendSwatch kind={item.kind} />
              <span>
                <strong className={styles['keyTerm']}>{item.term}:</strong> {item.meaning}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles['entries']} aria-labelledby="entries-heading">
        <div className={styles['sectionHead']}>
          <h2 id="entries-heading" className={styles['sectionLabel']}>
            Entries
          </h2>
          {published.length > 0 && (
            <p className={styles['sectionCount']}>
              {published.length} {published.length === 1 ? 'study' : 'studies'}
            </p>
          )}
        </div>

        {published.length === 0 ? (
          <p className={styles['empty']}>No entries have been published yet.</p>
        ) : (
          <ol className={styles['list']}>
            {published.map((entry) => (
              <li key={entry.id}>
                <CatalogPlate entry={entry} base={base} />
              </li>
            ))}
          </ol>
        )}
      </section>

      <section id="method" className={styles['method']} aria-labelledby="method-heading">
        <div className={styles['methodHead']}>
          <h2 id="method-heading" tabIndex={-1} className={styles['methodTitle']}>
            How the studies are made
          </h2>
          {first !== undefined && (
            <p className={styles['methodLink']}>
              <InternalLink href={`${itemHref(base, first.id)}#method`}>
                Read the method for {first.title}
              </InternalLink>
            </p>
          )}
        </div>
        <ol className={styles['methodList']}>
          {METHOD_POINTS.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ol>
      </section>
    </main>
  );
}
