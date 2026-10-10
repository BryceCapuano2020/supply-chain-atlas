import { describe, expect, it } from 'vitest';

import { catalogHtml, itemHtml } from '../../scripts/render-share-images.js';

import { testBikeEntry, testKettleEntry } from './fixtures/catalog';

import type { CatalogEntry } from '../contract/schema';

// The templates the share images are drawn from. The browser that draws them is not started here; these
// checks cover what goes into the page, which is what the image can show.

const FONT_ORIGIN = 'https://share.invalid/';

function hostileEntry(): CatalogEntry {
  return {
    ...testBikeEntry,
    title: 'Frame & <i>Fork</i> "Co"',
    category: 'Road <em>bicycle</em>',
    summary: 'Parts & "sites" <img src=x onerror=alert(1)>',
  };
}

/** Every URL in the markup. The image page may name only the font origin. */
function urlsIn(html: string): string[] {
  return [...html.matchAll(/https?:\/\/[^\s'")]+/g)].map((match) => match[0]);
}

describe('the item share image', () => {
  it('escapes the title, the category and the summary, so no markup from the data is drawn', () => {
    const html = itemHtml(hostileEntry(), '<svg></svg>');
    expect(html).toContain('Frame &amp; &lt;i&gt;Fork&lt;/i&gt; &quot;Co&quot;');
    expect(html).toContain('Road &lt;em&gt;bicycle&lt;/em&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toMatch(/<i>Fork|<em>bicycle|<img src=x/);
  });

  it('names no address except the font origin, so the image cannot reach the network', () => {
    const urls = urlsIn(itemHtml(testBikeEntry, '<svg></svg>'));
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(url.startsWith(FONT_ORIGIN)).toBe(true);
    }
  });

  it('puts the drawing on the plate, and the three counts and the revision date in the footer', () => {
    const drawing = '<svg id="drawing"></svg>';
    const html = itemHtml(testKettleEntry, drawing);
    expect(html).toContain(
      `<figure class="plate" style="margin: 0;" aria-hidden="true">${drawing}`,
    );
    expect(html).toContain(
      `>${testKettleEntry.counts.parts}</span><span class="figureLabel">parts`,
    );
    expect(html).toContain('Field note 098');
    expect(html).toContain('Revised Jan 23, 2026');
  });
});

describe('the catalog share image', () => {
  it('lists every entry as a ruled row, with its number, title and category escaped', () => {
    const html = catalogHtml([testKettleEntry, { ...testBikeEntry, title: 'A & B' }]);
    expect(html).toContain('098');
    expect(html).toContain('A &amp; B');
    expect(html).toContain('2 studies in the catalog');
    expect(html.match(/class="item"/g)).toHaveLength(2);
  });

  it('gives only the font origin as an address', () => {
    for (const url of urlsIn(catalogHtml([testBikeEntry, testKettleEntry]))) {
      expect(url.startsWith(FONT_ORIGIN)).toBe(true);
    }
  });
});
