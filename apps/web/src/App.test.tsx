import { fireEvent, render, screen, within } from '@testing-library/react';
import { forwardRef, useImperativeHandle } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import App from './App';
import { buildJourney } from './features/journey';
import { testBikeBundle } from './test/fixtures/bundle';
import { testBikeEntry, testKettleEntry } from './test/fixtures/catalog';
import { testKettleBundle } from './test/fixtures/kettle';

const STEP_TOTAL = buildJourney(testBikeBundle).length;
const lastCounter = `01 / ${String(STEP_TOTAL).padStart(2, '0')}`;

const stubs = vi.hoisted(() => ({ globeThrows: false }));

vi.mock('./features/globe/GlobeView', async () => {
  const React = await import('react');
  return {
    GlobeView: forwardRef(function GlobeStub(
      _props: { className?: string },
      ref: React.ForwardedRef<{ project: () => null }>,
    ) {
      useImperativeHandle(ref, () => ({ project: () => null }), []);
      if (stubs.globeThrows) {
        throw new Error('WebGL is unavailable in this test');
      }
      return React.createElement('div', { 'data-testid': 'globe-stub' });
    }),
  };
});

vi.mock('./features/illustration/ExplodedIllustration', async () => {
  const React = await import('react');
  return {
    ExplodedIllustration: forwardRef(function IllustrationStub(
      props: {
        title?: string;
        heroNodeIds: readonly string[];
        onSelectNode?: (id: string) => void;
      },
      ref: React.ForwardedRef<{ partRect: () => null; partRects: () => [] }>,
    ) {
      useImperativeHandle(ref, () => ({ partRect: () => null, partRects: () => [] }), []);
      return React.createElement(
        'figure',
        { 'aria-label': props.title },
        props.heroNodeIds.map((id) =>
          React.createElement(
            'button',
            { key: id, type: 'button', onClick: () => props.onSelectNode?.(id) },
            `Part ${id}`,
          ),
        ),
      );
    }),
  };
});

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input;
  }
  return input instanceof URL ? input.href : input.url;
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

const illustrationSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600"></svg>';

/** The catalog and the two fictional items. A test can replace any response with `respond`. */
function stubBundleFetch(respond: (url: string) => Response | null = () => null): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);
      const custom = respond(url);
      if (custom !== null) {
        return Promise.resolve(custom);
      }
      if (url.endsWith('/products/catalog.json')) {
        return Promise.resolve(jsonResponse([testBikeEntry, testKettleEntry]));
      }
      if (url.endsWith(`/products/${testBikeBundle.id}/bundle.json`)) {
        return Promise.resolve(jsonResponse(testBikeBundle));
      }
      if (url.endsWith('/products/test-kettle/bundle.json')) {
        return Promise.resolve(jsonResponse(testKettleBundle));
      }
      if (url.endsWith('.svg')) {
        return Promise.resolve(
          new Response(illustrationSvg, {
            status: 200,
            headers: { 'Content-Type': 'image/svg+xml' },
          }),
        );
      }
      return Promise.resolve(new Response('missing', { status: 404 }));
    }),
  );
}

/**
 * An intentional throw is reported twice: by React, through console.error, and by jsdom, as an uncaught
 * window error. This silences exactly that message in both places and records it, so the test can assert
 * that the error was raised. Any other error still reaches the console.
 */
function expectIntentionalError(message: string) {
  const original = console.error.bind(console);
  const logged: unknown[][] = [];
  const reported: string[] = [];
  const spy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    if (args.some((arg) => String(arg).includes(message))) {
      logged.push(args);
      return;
    }
    original(...args);
  });
  const onError = (event: ErrorEvent): void => {
    if (event.error instanceof Error && event.error.message === message) {
      reported.push(event.error.message);
      event.preventDefault();
    }
  };
  window.addEventListener('error', onError);
  return {
    assertRaised(): void {
      expect(logged.length, 'console.error calls for the intentional error').toBeGreaterThan(0);
      expect(reported.length, 'window errors for the intentional error').toBeGreaterThan(0);
    },
    dispose(): void {
      window.removeEventListener('error', onError);
      spy.mockRestore();
    },
  };
}

/** Mounts the app at `url`, and waits for the item's heading. */
async function mountLoaded(url: string = ITEM_URL) {
  window.history.replaceState(null, '', url);
  render(<App />);
  await screen.findByRole('heading', { level: 1, name: testBikeBundle.title });
  return screen.getByRole('region', { name: 'The stage' });
}

const ITEM_URL = '/items/test-bike/';

/** The caption's step title. It is a paragraph, not a heading, so the page keeps one h1. */
function captionTitle(stage: HTMLElement): string {
  const band = within(stage).getByRole('region', { name: 'Current step' });
  return band.querySelector('p[class*="title"]')?.textContent ?? '';
}

describe('App', () => {
  beforeEach(() => {
    stateReset();
    stubBundleFetch();
  });

  afterEach(() => {
    stateReset();
  });

  it('shows the wordmark while loading, then the masthead facts from the bundle', async () => {
    window.history.replaceState(null, '', ITEM_URL);
    render(<App />);
    expect(screen.getByRole('banner')).toHaveTextContent('Supply Chain Atlas');
    expect(screen.getByRole('status')).toHaveTextContent('Opening the atlas');

    expect(await screen.findByRole('heading', { level: 1, name: 'Test Bike' })).toBeInTheDocument();
    const components = testBikeBundle.nodes.filter((node) => node.kind === 'component').length;
    const cited = testBikeBundle.claims.filter((claim) => claim.tier === 'cited').length;
    const probable = testBikeBundle.claims.filter((claim) => claim.tier === 'probable').length;
    expect(screen.getByText('Parts', { selector: 'dt' }).closest('div')).toHaveTextContent(
      String(components),
    );
    expect(screen.getByText('Sources', { selector: 'dt' }).closest('div')).toHaveTextContent(
      String(testBikeBundle.sources.length),
    );
    const statements = screen.getByText('Statements', { selector: 'dt' }).closest('div');
    expect(statements).toHaveTextContent(`${cited} cited`);
    expect(statements).toHaveTextContent(`${probable} probable`);
    expect(
      screen.getAllByText('Open questions', { selector: 'dt' })[0]?.closest('div'),
    ).toHaveTextContent(String(testBikeBundle.gaps.length));
    expect(screen.getAllByText(testBikeBundle.product_scope).length).toBeGreaterThan(0);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('moves to the next step when Next is pressed, and the caption follows', async () => {
    const stage = await mountLoaded();
    expect(within(stage).getByText(lastCounter)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(
      within(stage).getByText(`02 / ${String(STEP_TOTAL).padStart(2, '0')}`),
    ).toBeInTheDocument();
    expect(within(stage).getByText('Exploded view')).toBeInTheDocument();
  });

  it('selects a part when its ledger row is pressed, and the chapter follows', async () => {
    await mountLoaded();
    const ledger = screen.getByRole('region', { name: 'Parts index' });
    const row = within(ledger)
      .getAllByRole('button')
      .find((button) => {
        const text = button.textContent;
        return text.includes('Wheelset') && !text.includes('Evidence');
      });
    if (row === undefined) {
      throw new Error('no ledger row for Wheelset');
    }

    fireEvent.click(row);

    expect(row).toHaveAttribute('aria-current', 'true');
    const stage = screen.getByRole('region', { name: 'The stage' });
    expect(captionTitle(stage)).toBe('Wheelset');
    // The stage caption and the chapter both name the part.
    expect(screen.getByRole('heading', { level: 2, name: 'Wheelset' })).toBeInTheDocument();
  });

  it('opens the evidence drawer from the caption and closes it with Escape', async () => {
    const stage = await mountLoaded(`${ITEM_URL}#step=part-frame`);
    fireEvent.click(within(stage).getByRole('button', { name: 'See the evidence' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Frame' })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('restores the step named in the URL hash, paused', async () => {
    const stage = await mountLoaded(`${ITEM_URL}#step=part-wheelset`);

    expect(captionTitle(stage)).toBe('Wheelset');
    expect(within(stage).getByRole('button', { name: 'Play the journey' })).toBeInTheDocument();
  });

  it('writes the current step back into the hash', async () => {
    const stage = await mountLoaded();
    fireEvent.click(within(stage).getByRole('button', { name: 'Next' }));
    expect(window.location.hash).toBe('#step=explode');
  });

  it('ignores an unknown step in the hash and starts at the first step', async () => {
    const stage = await mountLoaded(`${ITEM_URL}#step=nope`);
    expect(within(stage).getByText(lastCounter)).toBeInTheDocument();
  });

  it('record mode hides the top bar and footer and keeps playing', async () => {
    const stage = await mountLoaded(`${ITEM_URL}?record=1`);

    const banners = screen.queryAllByRole('banner').map((node) => node.outerHTML.slice(0, 120));
    expect(banners).toEqual([]);
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
    expect(within(stage).getByRole('button', { name: 'Pause' })).toBeInTheDocument();
  });

  it('shows the error state when the catalog is missing, with no address or validator text', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('missing', { status: 404 }))),
    );

    render(<App />);

    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('The catalog was not found.')).toBeInTheDocument();
    // The public page shows no URL or validator text; the detail goes to the console (C16).
    expect(alert).not.toHaveTextContent(/catalog\.json/);
    expect(log.mock.calls.some((call) => String(call[0]).includes('catalog.json'))).toBe(true);
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  });

  it('keeps the page when the globe fails, and says where the places are', async () => {
    stubs.globeThrows = true;
    const intentional = expectIntentionalError('WebGL is unavailable in this test');
    try {
      window.history.replaceState(null, '', ITEM_URL);
      render(<App />);
      expect(
        await screen.findByRole('heading', { level: 1, name: testBikeBundle.title }),
      ).toBeInTheDocument();
      expect(screen.getByText(/The globe could not be drawn on this device/)).toBeInTheDocument();
      intentional.assertRaised();
    } finally {
      intentional.dispose();
    }
  });

  it('shows the catalog at the site root, with both entries in number order and no item chrome', async () => {
    render(<App />);

    const heading = await screen.findByRole('heading', { level: 1, name: 'Supply Chain Atlas' });
    expect(heading).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: /^Test (Bike|Kettle)$/ });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/items/test-kettle/',
      '/items/test-bike/',
    ]);
    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).not.toBeInTheDocument();
    expect(document.title).toBe('Supply Chain Atlas: a catalog of object studies');
  });

  it('moves an old ?product= address to the item address, keeping the hash', async () => {
    window.history.replaceState(null, '', '/?product=test-bike#step=intro');
    render(<App />);

    expect(
      await screen.findByRole('heading', { level: 1, name: testBikeBundle.title }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe('/items/test-bike/');
    expect(window.location.search).toBe('');
    expect(window.location.hash).toBe('#step=intro');
  });

  it('shows the not-found page, with a way back, for an item that is not in the catalog', async () => {
    window.history.replaceState(null, '', '/items/no-such-item/');
    render(<App />);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'This page is not in the atlas.' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the catalog' })).toHaveAttribute('href', '/');
    expect(document.title).toBe('Not found · Supply Chain Atlas');
  });

  it('shows a page-level alert when the study itself cannot be loaded', async () => {
    stubBundleFetch((url) =>
      url.endsWith('/products/test-bike/bundle.json')
        ? new Response('missing', { status: 404 })
        : null,
    );
    window.history.replaceState(null, '', ITEM_URL);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<App />);

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('The study was not found.')).toBeInTheDocument();
    expect(screen.getByRole('banner')).toHaveTextContent('Field note 099');
  });

  it('moves between the catalog and an item without a reload, and back again', async () => {
    window.history.replaceState(null, '', '/');
    render(<App />);
    fireEvent.click(await screen.findByRole('link', { name: 'Test Kettle' }));

    expect(window.location.pathname).toBe('/items/test-kettle/');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Test Kettle' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Test Kettle · Field note 098 · Supply Chain Atlas');

    window.history.replaceState(null, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Supply Chain Atlas' }),
    ).toBeInTheDocument();
  });

  it('opens the method section of an item that is linked with #method', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    try {
      await mountLoaded(`${ITEM_URL}#method`);
      expect(scroll).toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    }
  });
});

function stateReset(): void {
  stubs.globeThrows = false;
  window.history.replaceState(null, '', '/');
}
