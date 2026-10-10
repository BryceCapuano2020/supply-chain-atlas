import { useEffect, useState } from 'react';

import { isRecordMode } from './app/hash';
import { ProductPage } from './app/ProductPage';
import styles from './app/Status.module.css';
import { BundleLoadError, loadBundle, loadIndex } from './contract/load';

import type { Bundle } from './contract/types';

type ViewState =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'error'; error: unknown }
  | { status: 'ready'; bundle: Bundle };

/** The public text for a failed load. The technical detail goes to the console, never to the page. */
function describeError(error: unknown): { title: string; detail: string } {
  if (error instanceof BundleLoadError) {
    const copy: Record<BundleLoadError['kind'], { title: string; detail: string }> = {
      network: {
        title: 'The product data could not be reached.',
        detail: 'Check the connection, then reload the page.',
      },
      not_found: {
        title: 'The product data was not found.',
        detail: 'The address may be wrong, or the data has moved.',
      },
      invalid: {
        title: 'The product data did not pass validation.',
        detail: 'The data needs a fix before it can be shown.',
      },
      server: {
        title: 'The product data is temporarily unavailable.',
        detail: 'Try again in a few minutes.',
      },
    };
    return copy[error.kind];
  }
  return {
    title: 'Something went wrong while loading the product.',
    detail: 'Reload the page to try again.',
  };
}

function requestedProductId(): string | null {
  return new URLSearchParams(window.location.search).get('product');
}

export default function App() {
  const [view, setView] = useState<ViewState>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function load() {
      try {
        const index = await loadIndex(import.meta.env.BASE_URL, signal);
        const id = requestedProductId() ?? index[0]?.id;
        if (id === undefined) {
          setView({ status: 'empty' });
          return;
        }
        const bundle = await loadBundle(import.meta.env.BASE_URL, id, signal);
        setView({ status: 'ready', bundle });
      } catch (error) {
        if (signal.aborted) {
          return;
        }
        console.error(error);
        setView({ status: 'error', error });
      }
    }

    void load();
    return () => {
      controller.abort();
    };
  }, []);

  if (view.status === 'ready') {
    return (
      <ProductPage
        bundle={view.bundle}
        baseUrl={import.meta.env.BASE_URL}
        record={isRecordMode(window.location.search)}
      />
    );
  }

  return (
    <>
      <header className={styles['topbar']}>
        <span className={styles['wordmark']}>Supply Chain Atlas</span>
      </header>
      <main className={styles['page']}>
        {view.status === 'loading' && (
          <section className={styles['status']} role="status" aria-live="polite">
            <p className={styles['label']}>Loading</p>
            <p className={styles['title']}>Opening the atlas</p>
          </section>
        )}

        {view.status === 'empty' && (
          <section className={styles['status']}>
            <p className={styles['label']}>No products</p>
            <p className={styles['title']}>No products have been published yet.</p>
          </section>
        )}

        {view.status === 'error' && <ErrorState error={view.error} />}
      </main>
    </>
  );
}

function ErrorState({ error }: { error: unknown }) {
  const { title, detail } = describeError(error);
  return (
    <section className={`${styles['status']} ${styles['statusError']}`} role="alert">
      <p className={styles['label']}>Could not load</p>
      <p className={styles['title']}>{title}</p>
      <p className={styles['detail']}>{detail}</p>
    </section>
  );
}
