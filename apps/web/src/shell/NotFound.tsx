import { InternalLink } from './InternalLink';
import styles from './NotFound.module.css';
import { catalogHref } from './route';

import type { JSX } from 'react';

/** The page for an address that names nothing on the site. It offers the catalog, and it says nothing else. */
export function NotFound({ base }: { base: string }): JSX.Element {
  return (
    <main id="main" tabIndex={-1} className={styles['page']}>
      <p className={styles['label']}>Not found</p>
      <h1 className={styles['title']}>This page is not in the atlas.</h1>
      <p className={styles['detail']}>
        The address may be mistyped, or the study may have moved. Every study is listed in the
        catalog.
      </p>
      <p className={styles['action']}>
        <InternalLink href={catalogHref(base)}>Back to the catalog</InternalLink>
      </p>
    </main>
  );
}
