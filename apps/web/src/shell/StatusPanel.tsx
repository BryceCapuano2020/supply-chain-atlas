import styles from './StatusPanel.module.css';

import type { JSX } from 'react';

interface StatusPanelProps {
  label: string;
  title: string;
  detail?: string | undefined;
  tone?: 'neutral' | 'error';
}

/**
 * A page-level message: loading, empty, or a load failure. A failure is an alert; loading is a polite
 * status. Each keeps one heading level so the page still has one h1 once the content arrives.
 */
export function StatusPanel({
  label,
  title,
  detail,
  tone = 'neutral',
}: StatusPanelProps): JSX.Element {
  const isError = tone === 'error';
  return (
    <section
      className={`${styles['status']} ${isError ? styles['error'] : ''}`}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? undefined : 'polite'}
    >
      <p className={styles['label']}>{label}</p>
      <p className={styles['title']}>{title}</p>
      {detail !== undefined && <p className={styles['detail']}>{detail}</p>}
    </section>
  );
}
