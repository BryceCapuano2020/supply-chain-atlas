import { LEGEND_ITEMS } from '../../data';

import { LegendSwatch } from './LegendSwatch';
import styles from './TierLegend.module.css';

import type { JSX } from 'react';

/** The four marks and what each one means, in the words of the one legend definition. */
export function TierLegend(): JSX.Element {
  return (
    <section className={styles['legend']} aria-label="How to read the marks">
      <ul className={styles['list']}>
        {LEGEND_ITEMS.map((item) => (
          <li key={item.kind} className={styles['item']}>
            <LegendSwatch kind={item.kind} />
            <span>
              <strong className={styles['term']}>{item.term}:</strong> {item.meaning}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
