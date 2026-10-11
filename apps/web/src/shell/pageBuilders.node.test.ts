import { describe, expect, it } from 'vitest';

import {
  formatDay,
  headEntries,
  headTags,
  homeSkeleton,
  itemSkeleton,
  pageSet,
  publishedItems,
  SHARE_META_NAME,
  withPage,
} from '../../scripts/site-pages.js';
import { formatDay as formatDataDay } from '../data/format';
import { testBikeEntry, testKettleEntry } from '../test/fixtures/catalog';

import type { CatalogEntry } from '../contract/schema';

const TEMPLATE = `<!doctype html><html><head><meta charset="utf-8" /><title>Template</title>
<meta name="description" content="template" /><meta property="og:title" content="template" />
<link rel="canonical" href="https://template.invalid/" /><script type="module" src="/assets/app.js"></script></head>
<body><div id="root"></div></body></html>`;

/** The four sequences a String.replace reads as patterns. */
const HOSTILE = "Costs $& and $' tails, $` before, and $$5 parts.";

function hostile(entry: CatalogEntry): CatalogEntry {
  return {
    ...entry,
    title: `Frame ${HOSTILE}`,
    subtitle: `Subtitle ${HOSTILE}`,
    summary: `Summary ${HOSTILE} It has two sentences.`,
  };
}

function count(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

describe('the page builder splices with function replacers', () => {
  it('writes exactly one head and one root for a title, subtitle and summary with $ sequences', () => {
    const catalog = [hostile(testBikeEntry)];
    const files = pageSet({
      template: TEMPLATE,
      catalog,
      origin: 'https://example.org',
      base: '/',
      hasShare: () => true,
    });
    for (const file of files.filter((candidate) => candidate.path.endsWith('.html'))) {
      expect(count(file.content, '</head>')).toBe(1);
      expect(count(file.content, '<div id="root">')).toBe(1);
      // The template's own module script survives exactly once.
      expect(count(file.content, '<script type="module" src="/assets/app.js"></script>')).toBe(1);
    }
    const item = files.find((file) => file.path === 'items/test-bike/index.html');
    expect(item).toBeDefined();
    // The literal text is preserved, escaped only as HTML requires.
    expect(item?.content).toContain('Costs $&amp; and $&#39; tails, $` before, and $$5 parts.');
    expect(item?.content).toContain('Subtitle Costs $&amp;');
  });

  it('keeps the literal text when a title holds $ sequences in the skeleton and the title tag', () => {
    const entry = hostile(testBikeEntry);
    const head = headTags({
      title: entry.title,
      description: entry.summary ?? '',
      canonical: 'https://example.org/items/test-bike/',
      image: null,
    });
    const page = withPage(TEMPLATE, head, itemSkeleton(entry, '/'));
    expect(count(page, '</head>')).toBe(1);
    expect(page).toContain(
      '<title>Frame Costs $&amp; and $&#39; tails, $` before, and $$5 parts.</title>',
    );
    expect(page).toContain('<h1 class="scv-pre-title">Frame Costs $&amp;');
  });

  it('keeps the rest of the template when the root element is spliced', () => {
    const page = withPage(TEMPLATE, ['<meta name="x" content="y" />'], '<p>$&amp;$1</p>');
    expect(page).toContain('<div id="root"><p>$&amp;$1</p></div>');
    expect(page).toContain('</body></html>');
  });
});

describe('the not-found page', () => {
  it('is noindex and has no canonical link, so it does not claim the home page', () => {
    const files = pageSet({
      template: TEMPLATE,
      catalog: [testBikeEntry],
      origin: 'https://example.org',
      base: '/atlas/',
    });
    const notFound = files.find((file) => file.path === '404.html');
    expect(notFound?.content).toContain('<meta name="robots" content="noindex" />');
    expect(notFound?.content).not.toContain('rel="canonical"');
    expect(notFound?.content).not.toContain('og:url');
    expect(notFound?.content).not.toContain('https://template.invalid/');
  });
});

describe('the catalog order, as scripts/sync_products.py gives it', () => {
  it('puts an unnumbered entry first, then numbered ones by number, and breaks ties by id', () => {
    const unnumbered = { ...testKettleEntry, id: 'legacy', number: undefined };
    const tieB = { ...testBikeEntry, id: 'b-tie', number: 5 };
    const tieA = { ...testBikeEntry, id: 'a-tie', number: 5 };
    const ordered = publishedItems([testBikeEntry, tieB, testKettleEntry, tieA, unnumbered]);
    expect(ordered.map((entry) => entry.id)).toEqual([
      'legacy',
      'a-tie',
      'b-tie',
      'test-kettle',
      'test-bike',
    ]);
  });
});

describe('the head as data, shared with the app', () => {
  it('lists the Open Graph and Twitter tags, and names the share image only when one is made', () => {
    const withImage = headEntries({
      title: 'T',
      description: 'D',
      canonical: 'https://example.org/',
      image: 'https://example.org/share/catalog.png',
      shareNames: ['catalog'],
    });
    const keys = withImage.map((entry) => ('key' in entry ? entry.key : entry.kind));
    expect(keys).toEqual(
      expect.arrayContaining(['og:image', 'twitter:image', 'og:url', SHARE_META_NAME]),
    );
    const card = withImage.find((entry) => entry.kind === 'meta' && entry.key === 'twitter:card');
    expect(card).toMatchObject({ content: 'summary_large_image' });

    const withoutImage = headTags({
      title: 'T',
      description: 'D',
      canonical: 'https://example.org/',
      image: null,
    }).join('\n');
    expect(withoutImage).toContain('<meta name="twitter:card" content="summary" />');
    expect(withoutImage).not.toContain('og:image');
  });

  it('writes the JSON-LD of an item, escaped so it cannot end its element', () => {
    const entry = { ...testBikeEntry, summary: 'A </script><script>alert(1)</script> summary.' };
    const tags = headTags({
      title: 'T',
      description: 'D',
      canonical: 'https://example.org/items/test-bike/',
      image: null,
      jsonLd: { name: entry.title, description: entry.summary },
    });
    const script = tags.find((tag) => tag.startsWith('<script type="application/ld+json">'));
    expect(script).toBeDefined();
    expect(script).not.toContain('</script><script>');
    expect(script).toContain('\\u003c/script>');
  });
});

describe('the skeletons and the date', () => {
  it('prints the date as "Oct 10, 2026" in UTC', () => {
    expect(formatDay('2026-10-10T03:17:03Z')).toBe('Oct 10, 2026');
    expect(formatDay('2026-01-23')).toBe('Jan 23, 2026');
    expect(formatDay('not a date')).toBe('not a date');
  });

  it('formats a day exactly as the app does, so the build and the page read the same date', () => {
    // The build script is plain Node and cannot import the app's source, so its formatter is its own
    // copy. This parity test is the proof that the two are the same function on every kind of input.
    const inputs = [
      '2026-01-15',
      '2026-10-10',
      '2026-10-10T03:17:03Z',
      '2026-10-10T23:30:00+02:00',
      '2026-12-31T23:59:59-05:00',
      'not a date',
      '',
    ];
    for (const value of inputs) {
      expect(formatDay(value), `formatDay(${JSON.stringify(value)})`).toBe(formatDataDay(value));
    }
  });

  it('gives the catalog skeleton the first object and exploration action without obsolete statistics', () => {
    const html = homeSkeleton([testBikeEntry, testKettleEntry], '/');
    expect(html).toContain('Studies');
    expect(html).toContain('Explore Test Kettle');
    expect(html).toContain('scv-pre-image');
    expect(html).not.toContain('Latest revision');
    expect(html).not.toContain('Parts traced');
    expect(html).toContain('>Method</span>');
  });

  it('prints the item skeleton with the method label and the object study fallback', () => {
    const bare = { ...testBikeEntry, number: undefined, category: undefined };
    const html = itemSkeleton(bare, '/');
    expect(html).toContain('Object study');
    expect(html).toContain('>Method</span>');
    expect(html).not.toContain('How this was researched');
  });
});
