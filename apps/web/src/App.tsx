import { useEffect, useState } from 'react';
import { BundleLoadError, loadBundle, loadIndex } from './contract/load';
import type { Bundle } from './contract/types';
import { ProductPage } from './app/ProductPage';
import { isRecordMode } from './app/hash';
import styles from './app/Status.module.css';

type ViewState =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'error'; error: unknown }
  | { status: 'ready'; bundle: Bundle };

function describeError(error: unknown): { title: string; detail: string } {
  if (error instanceof BundleLoadError) {
    const titles: Record<BundleLoadError['kind'], string> = {
      network: 'The product data could not be reached.',
      not_found: 'The product data was not found.',
      invalid: 'The product data did not pass validation.',
      server: 'The product data is temporarily unavailable.',
    };
    return { title: titles[error.kind], detail: error.message };
  }
  return {
    title: 'Something went wrong while loading the product.',
    detail: error instanceof Error ? error.message : String(error),
  };
}

function requestedProductId(): string | null {
  return new URLSearchParams(window.location.search).get('product');
}

export default function App() {
  const [view, setView] = useState<ViewState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const index = await loadIndex(import.meta.env.BASE_URL);
        if (cancelled) {
          return;
        }
        const id = requestedProductId() ?? index[0]?.id;
        if (id === undefined) {
          setView({ status: 'empty' });
          return;
        }
        const bundle = await loadBundle(import.meta.env.BASE_URL, id);
        if (!cancelled) {
          setView({ status: 'ready', bundle });
        }
      } catch (error) {
        if (!cancelled) {
          setView({ status: 'error', error });
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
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
      <header className={styles.topbar}>
        <span className={styles.wordmark}>Supply Chain Atlas</span>
      </header>
      <main className={styles.page}>
        {view.status === 'loading' && (
          <section className={styles.status} role="status" aria-live="polite">
            <p className={styles.label}>Loading</p>
            <p className={styles.title}>Opening the atlas</p>
          </section>
        )}

        {view.status === 'empty' && (
          <section className={styles.status}>
            <p className={styles.label}>No products</p>
            <p className={styles.title}>No products have been published yet.</p>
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
    <section className={`${styles.status} ${styles.statusError}`} role="alert">
      <p className={styles.label}>Could not load</p>
      <p className={styles.title}>{title}</p>
      <p className={styles.detail}>{detail}</p>
    </section>
  );
}
