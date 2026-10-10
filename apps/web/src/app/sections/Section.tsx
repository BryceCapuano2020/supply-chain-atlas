import { useId, type JSX, type ReactNode } from 'react';

import styles from './Section.module.css';

interface SectionProps {
  id: string;
  eyebrow: string;
  title: ReactNode;
  /** The region's accessible name, when it is not the title. */
  regionLabel?: string;
  lede?: ReactNode;
  /** The section's controls, shown at the right of its head on a wide screen. */
  actions?: ReactNode;
  children: ReactNode;
}

/**
 * One section of the item page: a rule, a mono eyebrow, a serif title and an optional lede, then the
 * content on the page measure. Every section below the stage is built from this, so the rhythm holds.
 * The title takes focus when a section is scrolled to, so it is focusable without a visible ring.
 */
export function Section({
  id,
  eyebrow,
  title,
  regionLabel,
  lede,
  actions,
  children,
}: SectionProps): JSX.Element {
  const headingId = useId();
  return (
    <section
      id={id}
      aria-labelledby={regionLabel === undefined ? headingId : undefined}
      aria-label={regionLabel}
      className={styles['section']}
    >
      <header className={styles['head']}>
        <div className={styles['headText']}>
          <p className={styles['eyebrow']}>{eyebrow}</p>
          <h2 id={headingId} tabIndex={-1} className={styles['title']}>
            {title}
          </h2>
          {lede !== undefined && <p className={styles['lede']}>{lede}</p>}
        </div>
        {actions !== undefined && <div className={styles['actions']}>{actions}</div>}
      </header>
      <div className={styles['body']}>{children}</div>
    </section>
  );
}
