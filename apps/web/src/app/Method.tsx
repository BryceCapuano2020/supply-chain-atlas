import { memo, useMemo, type JSX } from 'react';

import {
  indexBundle,
  LEGEND_ITEMS,
  SOURCE_KIND_LABEL,
  sourceKindCounts,
  tierCounts,
  formatDay,
  unverifiedCitationCount,
  unverifiedCountSentence,
} from '../data';
import { LegendSwatch } from '../features/evidence';

import styles from './Method.module.css';
import { Section } from './sections/Section';

import type { Bundle } from '../contract/types';

interface MethodProps {
  bundle: Bundle;
  bundleUrl: string;
}

function MethodView({ bundle, bundleUrl }: MethodProps): JSX.Element {
  const kinds = useMemo(() => sourceKindCounts(bundle), [bundle]);
  const counts = useMemo(() => tierCounts(bundle), [bundle]);
  const unverified = useMemo(
    () => unverifiedCitationCount(bundle.claims, indexBundle(bundle).snapshots),
    [bundle],
  );
  return (
    <Section
      id="method"
      eyebrow="Method"
      title="How to read this study"
      lede="Every line in this study rests on a statement. Each statement quotes a source, locates the quote in it, and gives the day the page was checked, with a record ID for that check."
    >
      <div className={styles['columns']}>
        <div className={styles['reading']}>
          <p className={styles['kicker']}>The four kinds of line</p>
          <ol className={styles['points']}>
            {LEGEND_ITEMS.map((item) => (
              <li key={item.kind} className={styles['point']}>
                <span className={styles['mark']}>
                  <LegendSwatch kind={item.kind} />
                </span>
                <span>
                  <strong className={styles['term']}>{item.term}:</strong> {item.meaning}
                </span>
              </li>
            ))}
          </ol>
          <p className={styles['scope']}>
            <span className={styles['kicker']}>Scope</span> {bundle.product_scope}
          </p>
        </div>

        <div className={styles['facts']}>
          <table className={styles['table']}>
            <caption className={styles['caption']}>About this study</caption>
            <tbody>
              <tr>
                <th scope="row">Researched</th>
                <td>
                  <time dateTime={bundle.researched_at}>{formatDay(bundle.researched_at)}</time>
                </td>
              </tr>
              {bundle.revised_at !== undefined && (
                <tr>
                  <th scope="row">Revised</th>
                  <td>
                    <time dateTime={bundle.revised_at}>{formatDay(bundle.revised_at)}</time>
                  </td>
                </tr>
              )}
              <tr>
                <th scope="row">Statements</th>
                <td>
                  {counts.cited} cited, {counts.probable} probable
                </td>
              </tr>
              <tr>
                <th scope="row">Sources</th>
                <td>
                  <ul className={styles['kinds']} aria-label="Sources by kind">
                    {kinds.map((item) => (
                      <li key={item.kind}>
                        {SOURCE_KIND_LABEL[item.kind]} <span>{item.count}</span>
                      </li>
                    ))}
                  </ul>
                </td>
              </tr>
              <tr>
                <th scope="row">Quotes not checked again</th>
                <td>{unverified === 0 ? 'None' : `${unverifiedCountSentence(unverified)}.`}</td>
              </tr>
            </tbody>
          </table>
          <p className={styles['download']}>
            <a className={styles['link']} href={bundleUrl} download={`${bundle.id}-bundle.json`}>
              Download the data (JSON)
            </a>
          </p>
        </div>
      </div>
    </Section>
  );
}

export const Method = memo(MethodView);
