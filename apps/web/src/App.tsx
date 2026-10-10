import { useEffect, useLayoutEffect, useMemo, useState, type JSX } from 'react';

import { isRecordMode } from './app/hash';
import { CONTROLS_ID, ProductPage } from './app/ProductPage';
import { CatalogPage, fieldNote, revisedOf, summaryOf } from './catalog';
import { loadCatalog, loadBundle } from './contract/load';
import { describeLoadError } from './shell/loadErrors';
import { replaceLocation, takePendingFocus, useLocationHref } from './shell/navigation';
import { NotFound } from './shell/NotFound';
import { usePageHead } from './shell/pageHead';
import { catalogHref, legacyTarget, resolveRoute, type Route } from './shell/route';
import { scrollToSection } from './shell/sections';
import { SiteFrame, type ItemChrome, type SkipLink } from './shell/SiteFrame';
import { StatusPanel } from './shell/StatusPanel';

import type { CatalogEntry } from './contract/schema';
import type { Bundle } from './contract/types';

const BASE_URL = import.meta.env.BASE_URL;
/** The static skeleton the build writes into #root (scripts/site-pages.js). */
const PREBOOT_ID = 'preboot';

type CatalogState =
  | { status: 'loading' }
  | { status: 'error'; error: unknown }
  | { status: 'ready'; entries: CatalogEntry[] };

type BundleState =
  { status: 'loading' } | { status: 'error'; error: unknown } | { status: 'ready'; bundle: Bundle };

/** The catalog, loaded once. Every page needs it: the front page lists it, and an item is checked against it. */
function useCatalog(): CatalogState {
  const [state, setState] = useState<CatalogState>({ status: 'loading' });
  useEffect(() => {
    const controller = new AbortController();
    loadCatalog(BASE_URL, controller.signal)
      .then((entries) => {
        setState({ status: 'ready', entries });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        console.error(error);
        setState({ status: 'error', error });
      });
    return () => {
      controller.abort();
    };
  }, []);
  return state;
}

/** The bundle of one item. A result for an earlier id is dropped, so the page never shows the wrong study. */
function useBundle(id: string | null): BundleState {
  const [result, setResult] = useState<{ id: string; state: BundleState } | null>(null);
  useEffect(() => {
    if (id === null) {
      return;
    }
    const controller = new AbortController();
    loadBundle(BASE_URL, id, controller.signal)
      .then((bundle) => {
        setResult({ id, state: { status: 'ready', bundle } });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        console.error(error);
        setResult({ id, state: { status: 'error', error } });
      });
    return () => {
      controller.abort();
    };
  }, [id]);
  if (id === null || result?.id !== id) {
    return { status: 'loading' };
  }
  return result.state;
}

function chromeFor(entry: CatalogEntry): ItemChrome {
  return {
    id: entry.id,
    fieldNote: fieldNote(entry),
    title: entry.title,
    researchedAt: entry.researched_at,
    revisedAt: revisedOf(entry),
  };
}

/** " · Field note 001" for a numbered entry, nothing for one without a number. */
function titleNote(entry: CatalogEntry): string {
  const note = fieldNote(entry);
  return note === null ? '' : ` · ${note}`;
}

const HOME_TITLE = 'Supply Chain Atlas: a catalog of object studies';
const HOME_DESCRIPTION =
  'Object studies that trace where the parts of everyday things come from, with the evidence for each line.';

export default function App(): JSX.Element {
  const href = useLocationHref();
  const url = useMemo(() => new URL(href), [href]);
  const route: Route = resolveRoute(url.pathname, url.search, BASE_URL);
  const catalog = useCatalog();

  const entry =
    catalog.status === 'ready' && (route.kind === 'item' || route.kind === 'legacy')
      ? catalog.entries.find((candidate) => candidate.id === route.id)
      : undefined;
  const bundle = useBundle(entry?.id ?? null);

  // A `?product=` address moves to the item's own address. The page on show is already that item.
  useEffect(() => {
    if (route.kind === 'legacy') {
      replaceLocation(legacyTarget(BASE_URL, route.id, url.search, url.hash));
    }
  }, [route, url.search, url.hash]);

  const record = (route.kind === 'item' || route.kind === 'legacy') && isRecordMode(url.search);
  const itemLoading = entry !== undefined && bundle.status === 'loading';
  const settled = catalog.status !== 'loading' && !itemLoading;
  // A page the build wrote has its skeleton on screen while its data loads, so the app draws nothing
  // until it has content, and then the skeleton goes in the same commit. A page without one (the dev server,
  // the not-found page) shows the loading panel.
  const [prebooted] = useState(() => document.getElementById(PREBOOT_ID) !== null);
  const waiting = !settled;
  useLayoutEffect(() => {
    if (!waiting) {
      document.getElementById(PREBOOT_ID)?.remove();
    }
  }, [waiting]);

  // After a move between pages, the new page takes focus once it has content, and a #method link
  // opens the method section. A plain load of the page does neither.
  useEffect(() => {
    if (!settled) {
      return;
    }
    const pending = takePendingFocus();
    if (url.hash === '#method' && entry !== undefined) {
      scrollToSection('method');
    } else if (pending) {
      document.getElementById('main')?.focus({ preventScroll: true });
    }
  }, [settled, href, entry, url.hash]);

  const head = headFor(route, entry, catalog.status === 'loading');
  usePageHead(head.title, head.description, head.path);

  const isNotFound =
    catalog.status === 'ready' &&
    (route.kind === 'notFound' ||
      ((route.kind === 'item' || route.kind === 'legacy') && entry === undefined));
  // The page has its content: the catalog, a not-found page, or a loaded study.
  const ready =
    catalog.status === 'ready' &&
    (route.kind === 'catalog' ||
      route.kind === 'notFound' ||
      entry === undefined ||
      bundle.status === 'ready');

  let content: JSX.Element;
  if (catalog.status === 'loading') {
    content = (
      <main id="main" tabIndex={-1}>
        <StatusPanel label="Loading" title="Opening the atlas" />
      </main>
    );
  } else if (catalog.status === 'error') {
    const message = describeLoadError(catalog.error, 'the catalog');
    content = (
      <main id="main" tabIndex={-1}>
        <StatusPanel
          tone="error"
          label="Could not load"
          title={message.title}
          detail={message.detail}
        />
      </main>
    );
  } else if (route.kind === 'catalog') {
    content = <CatalogPage entries={catalog.entries} base={BASE_URL} />;
  } else if (entry === undefined || route.kind === 'notFound') {
    content = <NotFound base={BASE_URL} />;
  } else if (bundle.status === 'loading') {
    content = (
      <main id="main" tabIndex={-1}>
        <StatusPanel label="Loading" title={`Opening ${entry.title}`} />
      </main>
    );
  } else if (bundle.status === 'error') {
    const message = describeLoadError(bundle.error, 'the study');
    content = (
      <main id="main" tabIndex={-1}>
        <StatusPanel
          tone="error"
          label="Could not load"
          title={message.title}
          detail={message.detail}
        />
      </main>
    );
  } else {
    content = (
      <ProductPage
        key={bundle.bundle.id}
        bundle={bundle.bundle}
        baseUrl={BASE_URL}
        record={record}
      />
    );
  }

  if (waiting && prebooted) {
    return <></>;
  }

  const skip: SkipLink | undefined =
    entry === undefined
      ? undefined
      : { href: `#${CONTROLS_ID}`, label: 'Skip to the journey controls' };
  return (
    <SiteFrame
      base={BASE_URL}
      skip={skip}
      item={entry === undefined ? undefined : chromeFor(entry)}
      bare={record}
      method={!isNotFound}
      footer={ready}
    >
      {content}
    </SiteFrame>
  );
}

/** The title, description and canonical path of the page on show. The item values match the pre-generated page. */
function headFor(
  route: Route,
  entry: CatalogEntry | undefined,
  catalogLoading: boolean,
): { title: string; description: string; path: string } {
  const home = catalogHref(BASE_URL);
  if (
    route.kind === 'catalog' ||
    (route.kind !== 'notFound' && entry === undefined && catalogLoading)
  ) {
    return { title: HOME_TITLE, description: HOME_DESCRIPTION, path: home };
  }
  if (route.kind === 'notFound' || entry === undefined) {
    return {
      title: 'Not found · Supply Chain Atlas',
      description: 'This page is not in the atlas.',
      path: home,
    };
  }
  return {
    title: `${entry.title}${titleNote(entry)} · Supply Chain Atlas`,
    description: summaryOf(entry),
    path: `${home}items/${encodeURIComponent(entry.id)}/`,
  };
}
