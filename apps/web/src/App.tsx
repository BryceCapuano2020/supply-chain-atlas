import { useEffect, useState } from 'react';
import { BundleLoadError, loadBundle, loadIndex } from './contract/load';
import type { Bundle } from './contract/types';
import { tierCounts } from './data/selectors';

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

  return (
    <>
      <header className="topbar">
        <span className="wordmark">Supply Chain Atlas</span>
      </header>
      <main className="page">
        {view.status === 'loading' && (
          <section className="status" role="status" aria-live="polite">
            <p className="label">Loading</p>
            <p className="status__title">Opening the atlas</p>
          </section>
        )}

        {view.status === 'empty' && (
          <section className="status">
            <p className="label">No products</p>
            <p className="status__title">No products have been published yet.</p>
          </section>
        )}

        {view.status === 'error' && <ErrorState error={view.error} />}

        {view.status === 'ready' && <ProductSummary bundle={view.bundle} />}
      </main>
    </>
  );
}

function ErrorState({ error }: { error: unknown }) {
  const { title, detail } = describeError(error);
  return (
    <section className="status status--error" role="alert">
      <p className="label">Could not load</p>
      <p className="status__title">{title}</p>
      <p className="status__detail">{detail}</p>
    </section>
  );
}

function ProductSummary({ bundle }: { bundle: Bundle }) {
  const counts = tierCounts(bundle);
  return (
    <article className="product">
      <div>
        <p className="label">Product study</p>
        <h1 className="product__title">{bundle.title}</h1>
      </div>
      <p className="product__subtitle">{bundle.subtitle}</p>
      <dl className="facts">
        <div>
          <dt>Scope</dt>
          <dd>{bundle.product_scope}</dd>
        </div>
        <div>
          <dt>Cited claims</dt>
          <dd>{counts.cited}</dd>
        </div>
        <div>
          <dt>Probable claims</dt>
          <dd>{counts.probable}</dd>
        </div>
      </dl>
    </article>
  );
}
