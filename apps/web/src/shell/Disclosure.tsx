import { useEffect, useId, useRef, type JSX, type ReactNode } from 'react';

import styles from './Disclosure.module.css';
import { focusLandmark } from './sections';

interface DisclosureProps {
  id: string;
  title: string;
  meta?: ReactNode;
  children: ReactNode;
}

/** A complete secondary section, reachable by its original fragment and keyboard navigation. */
export function Disclosure({ id, title, meta, children }: DisclosureProps): JSX.Element {
  const headingId = useId();
  const frame = useRef<number | null>(null);

  useEffect(() => {
    const followHash = () => {
      if (window.location.hash !== `#${id}`) return;
      if (frame.current !== null) window.cancelAnimationFrame(frame.current);
      frame.current = window.requestAnimationFrame(() => {
        frame.current = null;
        void focusLandmark(id);
      });
    };
    followHash();
    window.addEventListener('hashchange', followHash);
    window.addEventListener('popstate', followHash);
    return () => {
      window.removeEventListener('hashchange', followHash);
      window.removeEventListener('popstate', followHash);
      if (frame.current !== null) window.cancelAnimationFrame(frame.current);
    };
  }, [id]);

  return (
    <section id={id} className={styles['section']} aria-labelledby={headingId}>
      <details data-section-disclosure aria-labelledby={headingId}>
        <summary className={styles['summary']}>
          <h2 id={headingId} tabIndex={-1} className={styles['title']}>
            {title}
          </h2>
          {meta !== undefined && <span className={styles['meta']}>{meta}</span>}
        </summary>
        <div className={styles['body']}>{children}</div>
      </details>
    </section>
  );
}
