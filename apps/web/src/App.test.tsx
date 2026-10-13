import { fireEvent, render, screen, within } from '@testing-library/react';
import { forwardRef, useImperativeHandle } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import App from './App';
import { testBikeBundle } from './test/fixtures/bundle';
import { testBikeEntry, testKettleEntry } from './test/fixtures/catalog';
import { testKettleBundle } from './test/fixtures/kettle';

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
  const band = within(stage).getByRole('region', { name: 'Current finding' });
  return within(band).getByRole('heading', { level: 2 }).textContent;
}

describe('App', () => {
  beforeEach(() => {
    stateReset();
    stubBundleFetch();
  });

  afterEach(() => {
    stateReset();
  });

  it('restores component evidence coherently when a stale link names a different part', async () => {
    const stage = await mountLoaded(`${ITEM_URL}?part=wheelset&claim=c-frame-spec`);
    const dialog = await screen.findByRole('dialog', { name: 'Frame' });
    expect(dialog).toHaveTextContent('The Test Bike frame is a 6061 aluminium alloy frame.');
    expect(captionTitle(stage)).toBe('Frame');
  });

  it('shows the wordmark while loading, then the masthead facts from the bundle', async () => {
    window.history.replaceState(null, '', ITEM_URL);
    render(<App />);
    expect(screen.getByRole('banner')).toHaveTextContent('Supply Chain Atlas');
    expect(screen.getByRole('status')).toHaveTextContent('Opening the atlas');

    expect(await screen.findByRole('heading', { level: 1, name: 'Test Bike' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveTextContent(testBikeBundle.subtitle);
    expect(screen.getByRole('main')).toHaveTextContent(testBikeBundle.summary ?? '');
    // The product scope is in the method section, which is a lazy chunk after the stage.
    expect((await screen.findAllByText(testBikeBundle.product_scope)).length).toBeGreaterThan(0);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('moves directly from the overview to the first part when Next is pressed', async () => {
    const stage = await mountLoaded();
    expect(captionTitle(stage)).toBe('Explore the parts');
    fireEvent.click(within(stage).getByRole('button', { name: /^Next:/ }));
    expect(captionTitle(stage)).toBe('Frame');
    expect(within(stage).getAllByText('Part 1 of 2')[0]).toBeInTheDocument();
    expect(window.location.hash).toBe('#step=part-frame');
  });

  it('selects a part when its ledger row is pressed, and the chapter follows', async () => {
    await mountLoaded();
    const ledger = await screen.findByRole('region', { name: 'Parts' });
    const row = within(ledger)
      .getAllByRole('button')
      .find((button) => {
        const text = button.textContent;
        return text.includes('Wheelset') && !/evidence/i.test(text);
      });
    if (row === undefined) {
      throw new Error('no ledger row for Wheelset');
    }

    fireEvent.click(row);

    expect(row).toHaveAttribute('aria-current', 'true');
    const stage = screen.getByRole('region', { name: 'The stage' });
    expect(captionTitle(stage)).toBe('Wheelset');
    // The stage caption and the chapter both name the part.
    // The dossier is a lazy section, so its heading arrives after its chunk loads.
    expect(
      within(await screen.findByRole('region', { name: 'Wheelset' })).getByRole('heading', {
        level: 2,
        name: 'Wheelset',
      }),
    ).toBeInTheDocument();
  });

  it('opens the part’s complete source trail and closes it with Escape', async () => {
    await mountLoaded(`${ITEM_URL}#step=part-frame`);
    fireEvent.click(await screen.findByRole('button', { name: 'All evidence for Frame' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Frame' })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('restores the step named in the URL hash, paused', async () => {
    const stage = await mountLoaded(`${ITEM_URL}#step=part-wheelset`);

    expect(captionTitle(stage)).toBe('Wheelset');
    expect(within(stage).queryByRole('button', { name: 'Play' })).not.toBeInTheDocument();
    expect(within(stage).getAllByText('Part 2 of 2')[0]).toBeInTheDocument();
    expect(within(stage).getByRole('status')).toHaveTextContent(
      'Part 2 of 2: Wheelset, Maker and factory',
    );
  });

  it('writes the current step back into the hash', async () => {
    const stage = await mountLoaded();
    fireEvent.click(within(stage).getByRole('button', { name: /^Next:/ }));
    expect(window.location.hash).toBe('#step=part-frame');
  });

  it('cancels deferred stage focus when a new step supersedes it or the study unmounts', async () => {
    let nextFrame = 0;
    const request = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => ++nextFrame);
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    window.history.replaceState(null, '', ITEM_URL);
    const view = render(<App />);
    try {
      await screen.findByRole('heading', { level: 1, name: testBikeBundle.title });
      const stage = screen.getByRole('region', { name: 'The stage' });
      fireEvent.click(within(stage).getByRole('button', { name: /^Next:/ }));
      const firstFrame = request.mock.results.at(-1)?.value as number;
      fireEvent.click(within(stage).getByRole('button', { name: /^Next:/ }));
      const secondFrame = request.mock.results.at(-1)?.value as number;

      expect(cancel).toHaveBeenCalledWith(firstFrame);
      view.unmount();
      expect(cancel).toHaveBeenCalledWith(secondFrame);
    } finally {
      view.unmount();
      request.mockRestore();
      cancel.mockRestore();
    }
  });

  it('ignores an unknown step in the hash and starts at the first step', async () => {
    const stage = await mountLoaded(`${ITEM_URL}#step=nope`);
    expect(captionTitle(stage)).toBe('Explore the parts');
  });

  it('record mode is its own composition: one main with the title, and no site chrome or stage', async () => {
    window.history.replaceState(null, '', `${ITEM_URL}?record=1&capture=1`);
    render(<App />);

    // The loading shell has a main too, so the record's own heading is awaited first.
    await screen.findByRole('heading', { level: 1, name: testBikeBundle.title });
    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('data-beat', 'title');
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'The stage' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Play' })).not.toBeInTheDocument();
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
      window.history.replaceState(null, '', `${ITEM_URL}#step=overview`);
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

    const heading = await screen.findByRole('heading', { level: 1, name: 'Object studies' });
    expect(heading).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: /^Explore Test (Bike|Kettle)$/ });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/items/test-kettle/',
      '/items/test-bike/',
    ]);
    expect(screen.queryByRole('navigation', { name: 'Study navigation' })).not.toBeInTheDocument();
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
    expect(screen.getByRole('banner')).toHaveTextContent('Supply Chain Atlas');
    expect(screen.getByRole('banner')).not.toHaveTextContent('Field note 099');
  });

  it('moves between the catalog and an item without a reload, and back again', async () => {
    window.history.replaceState(null, '', '/');
    render(<App />);
    fireEvent.click(await screen.findByRole('link', { name: 'Explore Test Kettle' }));

    expect(window.location.pathname).toBe('/items/test-kettle/');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Test Kettle' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Test Kettle · Field note 098 · Supply Chain Atlas');

    window.history.replaceState(null, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Object studies' }),
    ).toBeInTheDocument();
  });

  it.each([
    ['test-bike', testBikeBundle.title],
    ['test-kettle', testKettleBundle.title],
  ])(
    'uses none of the banned interface words on the %s study, outside quoted source text',
    async (id, title) => {
      window.history.replaceState(null, '', `/items/${id}/`);
      render(<App />);
      await screen.findByRole('heading', { level: 1, name: title });
      // The sections below the stage are lazy chunks, so the page is read only once they are in it.
      await screen.findByRole('region', { name: 'Parts' });
      await screen.findByRole('heading', { name: 'Research method and data' });
      // The quoted text of a source is the one place the words may stand: quotes, passages and the
      // highlighted quote are removed before the page is read.
      const copy = document.body.cloneNode(true) as HTMLElement;
      for (const element of copy.querySelectorAll(
        'blockquote, details, mark, script, style, svg',
      )) {
        element.remove();
      }
      expect(copy).not.toHaveTextContent(
        /\b(entry|entries|item|items|component|components|claims?|gaps?|catalogue|dossier)\b/i,
      );
    },
  );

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
