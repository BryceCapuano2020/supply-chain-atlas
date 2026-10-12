import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  escapeHtml,
  headTags,
  HOME_DESCRIPTION,
  HOME_STATEMENT,
  HOME_TITLE,
  homeSkeleton,
  itemJsonLd,
  itemSkeleton,
  jsonForScript,
  pageSet,
  PREBOOT_CSS,
  PREBOOT_ID,
  publishedItems,
  robotsTxt,
  siteUrl,
  sitemapXml,
  withPage,
} from '../../scripts/site-pages.js';

import { testBikeBundle } from './fixtures/bundle';
import { testBikeEntry, testKettleEntry } from './fixtures/catalog';
import { testKettleBundle } from './fixtures/kettle';

import type { CatalogEntry } from '../contract/schema';

// The build's own page builders (scripts/site-pages.js), checked without a build. The fixtures are the
// two fictional items, so the expected values come from the same bundles the rest of the suite uses.

const ORIGIN = 'https://atlas.example.org';
const TEMPLATE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="description" content="site default" />
    <meta property="og:title" content="site default" />
    <title>Supply Chain Atlas: a catalog of object studies</title>
    <link rel="canonical" href="https://old.example/" />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/assets/index.js"></script>
  </body>
</html>
`;

function expectBalancedHtml(html: string): void {
  const voidElements = new Set([
    'area',
    'base',
    'br',
    'col',
    'embed',
    'hr',
    'img',
    'input',
    'link',
    'meta',
    'param',
    'source',
    'track',
    'wbr',
  ]);
  const stack: string[] = [];
  for (const match of html.matchAll(/<\/?([a-z][a-z0-9]*)\b[^>]*>/gi)) {
    const tag = match[1]?.toLowerCase();
    if (tag === undefined || voidElements.has(tag) || match[0].startsWith('<!')) {
      continue;
    }
    if (match[0].startsWith('</')) {
      expect(stack.pop()).toBe(tag);
    } else if (!match[0].endsWith('/>')) {
      stack.push(tag);
    }
  }
  expect(stack).toEqual([]);
}

/** A catalog entry with HTML-special characters in its title and summary, the cases the escaping must handle. */
function hostileEntry(): CatalogEntry {
  return {
    ...testBikeEntry,
    id: 'hostile-item',
    number: 7,
    title: 'Frame & "Fork" <b>Co</b> \'Ltd\'',
    summary: 'Built from <script>alert("x")</script> steel & "aluminium"',
  };
}

function scriptBody(html: string): string {
  const match = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html);
  if (match?.[1] === undefined) {
    throw new Error('no JSON-LD block');
  }
  return match[1];
}

describe('escapeHtml', () => {
  it('escapes the five characters that can open markup or end an attribute', () => {
    expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
  });

  it('leaves ordinary text alone, and does not escape twice', () => {
    expect(escapeHtml('Field note 001')).toBe('Field note 001');
    expect(escapeHtml(escapeHtml('a & b'))).toBe('a &amp;amp; b');
  });
});

describe('head tags', () => {
  it('escapes a title and a summary with HTML-special characters in every tag that carries them', () => {
    const entry = hostileEntry();
    const tags = headTags({
      title: `${entry.title} · Supply Chain Atlas`,
      description: entry.summary ?? '',
      canonical: siteUrl(ORIGIN, '/', 'items/hostile-item/'),
      image: null,
      jsonLd: itemJsonLd(entry, { canonical: ORIGIN, dataUrl: ORIGIN }),
    }).join('\n');

    expect(tags).toContain('<title>' + escapeHtml(entry.title) + ' · Supply Chain Atlas</title>');
    expect(tags).toContain(`content="${escapeHtml(entry.summary ?? '')}"`);
    expect(tags).not.toContain('<b>');
    expect(tags).not.toContain('<script>alert');
    expect(tags).not.toContain('"Fork"');
  });

  it('gives the share image its large card and names the image only when the file exists', () => {
    const withImage = headTags({
      title: 'T',
      description: 'D',
      canonical: ORIGIN,
      image: `${ORIGIN}/share/a.png`,
    }).join('\n');
    expect(withImage).toContain('twitter:card" content="summary_large_image"');
    expect(withImage).toContain('og:image:width');

    const without = headTags({ title: 'T', description: 'D', canonical: ORIGIN, image: null }).join(
      '\n',
    );
    expect(without).toContain('twitter:card" content="summary"');
    expect(without).not.toContain('og:image');
  });

  it('marks a page noindex only when asked', () => {
    const noindex = headTags({
      title: 'N',
      description: 'D',
      canonical: ORIGIN,
      image: null,
      noindex: true,
    });
    expect(noindex).toContain('<meta name="robots" content="noindex" />');
    expect(
      headTags({ title: 'N', description: 'D', canonical: ORIGIN, image: null }),
    ).not.toContain('<meta name="robots" content="noindex" />');
  });
});

describe('JSON-LD', () => {
  it('is valid JSON, and no string in it can close the script element early', () => {
    const entry = hostileEntry();
    const block = jsonForScript({
      name: entry.title,
      description: entry.summary,
      tag: '</script>',
    });
    expect(block).not.toContain('<');
    expect(JSON.parse(block)).toEqual({
      name: entry.title,
      description: entry.summary,
      tag: '</script>',
    });
  });

  it('is a schema.org Dataset whose text round-trips through the script block', () => {
    const entry = hostileEntry();
    const html = headTags({
      title: 'T',
      description: 'D',
      canonical: ORIGIN,
      image: null,
      jsonLd: itemJsonLd(entry, { canonical: `${ORIGIN}/items/hostile-item/`, dataUrl: ORIGIN }),
    }).join('\n');
    const parsed = JSON.parse(scriptBody(html)) as Record<string, unknown>;
    expect(parsed['@type']).toBe('Dataset');
    expect(parsed.name).toBe(`Supply Chain Atlas, Field note 007: ${entry.title}`);
    expect(parsed.description).toBe(entry.summary);
    expect(parsed.identifier).toBe('hostile-item');
  });
});

describe('canonical links', () => {
  it('joins the origin and the base path for the root and for a sub-path, with no double slash', () => {
    expect(siteUrl(ORIGIN, '/')).toBe(`${ORIGIN}/`);
    expect(siteUrl(ORIGIN, '/', 'items/x/')).toBe(`${ORIGIN}/items/x/`);
    expect(siteUrl(ORIGIN, '/atlas/')).toBe(`${ORIGIN}/atlas/`);
    expect(siteUrl(ORIGIN, '/atlas/', 'items/x/')).toBe(`${ORIGIN}/atlas/items/x/`);
    expect(siteUrl(ORIGIN, '/atlas/', 'share/x.png')).not.toContain('//share');
  });

  it('gives every page of a sub-path build its canonical address under the base', () => {
    const files = pageSet({
      template: TEMPLATE,
      catalog: [testBikeEntry, testKettleEntry],
      origin: ORIGIN,
      base: '/atlas/',
    });
    const canonicalOf = (path: string) => {
      const file = files.find((candidate) => candidate.path === path);
      return /<link rel="canonical" href="([^"]+)"/.exec(file?.content ?? '')?.[1];
    };
    expect(canonicalOf('index.html')).toBe(`${ORIGIN}/atlas/`);
    expect(canonicalOf('items/test-bike/index.html')).toBe(`${ORIGIN}/atlas/items/test-bike/`);
    expect(canonicalOf('items/test-kettle/index.html')).toBe(`${ORIGIN}/atlas/items/test-kettle/`);
  });
});

describe('withPage', () => {
  it('replaces the template head with the page head, and puts the skeleton in #root', () => {
    const html = withPage(
      TEMPLATE,
      headTags({ title: 'New', description: 'D', canonical: ORIGIN, image: null }),
      '<p>skeleton</p>',
    );
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).toContain('<title>New</title>');
    expect(html).not.toContain('site default');
    expect(html).not.toContain('old.example');
    expect(html).toContain('<div id="root"><p>skeleton</p></div>');
    expect(html.indexOf('<title>New')).toBeLessThan(html.indexOf('</head>'));
  });

  it('gives the same result when it runs again on its own output', () => {
    const tags = headTags({ title: 'New', description: 'D', canonical: ORIGIN, image: null });
    const once = withPage(TEMPLATE, tags, '<p>x</p>');
    expect(withPage(once, tags, '<p>x</p>')).toBe(once);
  });

  it('refuses a template without a head or without #root', () => {
    expect(() => withPage('<html><body><div id="root"></div></body></html>', [])).toThrow(
      /no <\/head>/,
    );
    expect(() => withPage('<html><head></head><body></body></html>', [])).toThrow(/no #root/);
  });
});

describe('skeletons', () => {
  it('gives an item its compact identity, matching header and build description, escaped', () => {
    const entry = hostileEntry();
    const html = itemSkeleton(entry, '/');
    expect(html).toContain(`id="${PREBOOT_ID}"`);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain(`<h1 class="scv-pre-title">${escapeHtml(entry.title)}</h1>`);
    expect(html).toContain('aria-label="Study navigation"');
    expect(html).toContain('All studies');
    expect(html).toContain('class="scv-pre-back-compact">Atlas</span>');
    expect(html).not.toContain('Who made its parts?');
    expect(html).not.toContain(`${escapeHtml(entry.title)}</li>`);
    expect(html).toContain(escapeHtml(entry.subtitle));
    expect(html).toContain(`Field note 007 · ${entry.category ?? ''}`);
    expect(html).not.toContain('<script');
    expect(html).not.toContain('probable');
    expect(html).not.toContain('scv-pre-facts');
  });

  it('uses an object image only from the matching public product directory under the deployment base', () => {
    const html = itemSkeleton(testBikeEntry, '/atlas/');
    expect(html).toContain('src="/atlas/products/test-bike/illustration.svg"');
    expect(itemSkeleton(testBikeEntry, 'atlas')).toContain(
      'src="/atlas/products/test-bike/illustration.svg"',
    );
    expect(
      itemSkeleton({ ...testBikeEntry, illustration_path: '../outside.svg' }, '/atlas/'),
    ).not.toContain('<img');
    expect(
      itemSkeleton(
        { ...testBikeEntry, illustration_path: 'test-kettle/illustration.svg' },
        '/atlas/',
      ),
    ).not.toContain('<img');
  });

  it('starts the front page with the first featured object and current catalog copy', () => {
    const html = homeSkeleton([testBikeEntry, testKettleEntry], '/atlas/');
    const kettle = html.indexOf('href="/atlas/items/test-kettle/"');
    const bike = html.indexOf('href="/atlas/items/test-bike/"');
    expect(kettle).toBeGreaterThan(0);
    expect(bike).toBe(-1);
    expect(html).toContain('<h1 class="scv-pre-title">Object studies</h1>');
    expect(html).toContain('The evidence behind everyday objects');
    expect(html).toContain(HOME_STATEMENT);
    expect(html).toContain('src="/atlas/products/test-kettle/illustration.svg"');
    expect(html).not.toContain('Supply Chain Atlas</h1>');
    expect(html).not.toContain('scv-pre-key');
    expect(html).not.toContain('Latest revision');
  });

  it('keeps the generated skeleton markup in the expected HTML structure', () => {
    const home = homeSkeleton([testBikeEntry], '/');
    const item = itemSkeleton(testBikeEntry, '/');
    expectBalancedHtml(home);
    expectBalancedHtml(item);
    expect(home.match(/<h1\b/g)).toHaveLength(1);
    expect(home).toContain('<article class="scv-pre-featured">');
    expect(home).toContain('class="scv-pre-image"');
    expect(item.match(/<h1\b/g)).toHaveLength(1);
    expect(item).toContain('<details class="scv-pre-contents"><summary>Contents</summary>');
    expect(item).toContain('<p class="scv-pre-caption-meta"><span>Orientation</span></p>');
    expect(item).toContain('<h2>Build overview</h2>');
    expect(item).toContain('<div class="scv-pre-figures" aria-hidden="true">');
    expect(item).toContain('<figcaption class="scv-pre-figure-head">Object locator</figcaption>');
    expect(item).toContain('<figcaption class="scv-pre-figure-head">Figure 2</figcaption>');
    expect(item.indexOf('Object locator')).toBeLessThan(item.indexOf('>Figure 2<'));
    expect(item).toContain('class="scv-pre-object-image"');
    expect(item).toContain('alt=""');
    expect(item).toContain(
      `<p class="scv-pre-finding">${escapeHtml(testBikeEntry.summary ?? testBikeEntry.subtitle)}</p>`,
    );
  });

  it('preboots the same 52px header and compact back link as the app shell', () => {
    const html = itemSkeleton(testBikeEntry, '/');
    expect(PREBOOT_CSS).toContain(
      '.scv-pre-top{display:flex;align-items:center;gap:8px 24px;min-height:52px;padding:3px',
    );
    expect(html).toContain(
      '<span aria-hidden="true">← </span><span class="scv-pre-back-full">All studies</span>',
    );
    expect(html).not.toContain('aria-current="page"');
  });

  it('reserves the hydrated first-screen geometry and matches the masthead at desktop and phone sizes', () => {
    const html = itemSkeleton(testBikeEntry, '/');
    expect(PREBOOT_CSS).toContain(
      '.scv-pre-title{margin:0;font-family:var(--font-serif);font-size:clamp(48px,4.5vw,64px);font-weight:500;line-height:.98;letter-spacing:-.025em',
    );
    expect(PREBOOT_CSS).toContain(
      '.scv-pre-masthead{display:grid;align-content:start;gap:0;padding:var(--space-4) 0}',
    );
    expect(PREBOOT_CSS).toContain(
      '.scv-pre-first-screen{display:grid;grid-template-rows:auto auto minmax(0,1fr);min-height:calc(100svh - 52px - var(--space-2))}',
    );
    expect(PREBOOT_CSS).toContain('.scv-pre-stage-slot{height:100%;min-height:0}');
    expect(html).toContain('<div class="scv-pre-stage-slot"><section class="scv-pre-stage"');
    expect(html).not.toContain('class="scv-pre-explore"><section');
    expect(PREBOOT_CSS).toContain(
      '.scv-pre-explore{display:inline-flex;align-items:center;width:fit-content;',
    );
    expect(PREBOOT_CSS).toContain(
      '.scv-pre-stage{display:grid;grid-template-rows:auto minmax(240px,1fr) auto;',
    );
    expect(PREBOOT_CSS).toContain(
      '.scv-pre-figures{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);',
    );
    expect(PREBOOT_CSS).toContain(
      '.scv-pre-control-main{display:grid;grid-template-columns:auto minmax(0,1fr);',
    );
    expect(PREBOOT_CSS).toContain('.scv-pre-control-transport{grid-column:1/-1}');
    expect(PREBOOT_CSS).toContain(
      '.scv-pre-control-main{grid-template-columns:minmax(0,1fr);gap:var(--space-2)}',
    );
    expect(html).toContain(
      '<div class="scv-pre-control-selection"><i class="scv-pre-control-select"></i></div><div class="scv-pre-control-transport"><i></i><i></i></div>',
    );
    expect(html).not.toContain('scv-pre-control-tabs');
    expect(html).not.toContain('Part 1 of');
    expect(PREBOOT_CSS).toContain('.scv-pre-title{font-size:clamp(36px,9vw,44px)}');
    expect(PREBOOT_CSS).not.toContain('var(--space-5)');
    expect(html.indexOf('<h2>Build overview</h2>')).toBeLessThan(
      html.indexOf('class="scv-pre-figures"'),
    );
    expect(html.indexOf('class="scv-pre-figures"')).toBeLessThan(
      html.indexOf('class="scv-pre-controls"'),
    );
    expect(html).not.toContain('onclick=');
  });

  it('escapes hostile catalog text and refuses an unsafe illustration path', () => {
    const entry = {
      ...hostileEntry(),
      illustration_path: '../../evil.svg',
    };
    const html = homeSkeleton([entry], '/');
    expect(html).toContain(escapeHtml(entry.title));
    expect(html).toContain(escapeHtml(entry.summary ?? ''));
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('../../evil.svg');
    expect(html).not.toContain('<img');
  });

  it('uses the statement the app prints, so the two copies cannot drift apart', () => {
    const source = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), '../catalog/CatalogPage.tsx'),
      'utf8',
    );
    // The JSX breaks the sentence across lines; the app prints it on one line.
    const printed = source.replace(/\s+/g, ' ');
    expect(printed).toContain(HOME_STATEMENT);
  });
});

describe('the page set', () => {
  it('writes the home page, one page per item in number order, the 404 page, the sitemap and robots.txt', () => {
    const files = pageSet({
      template: TEMPLATE,
      catalog: [testBikeEntry, testKettleEntry],
      origin: ORIGIN,
      base: '/',
    });
    expect(files.map((file) => file.path)).toEqual([
      'index.html',
      'items/test-kettle/index.html',
      'items/test-bike/index.html',
      '404.html',
      'sitemap.xml',
      'robots.txt',
    ]);
  });

  it('gives the front page the site title and description', () => {
    const home = pageSet({
      template: TEMPLATE,
      catalog: [testBikeEntry],
      origin: ORIGIN,
      base: '/',
    }).find((file) => file.path === 'index.html');
    expect(home?.content).toContain(`<title>${HOME_TITLE}</title>`);
    expect(home?.content).toContain(`<meta name="description" content="${HOME_DESCRIPTION}" />`);
  });

  it('preloads only the page data needed by each generated route under root and subpath builds', () => {
    for (const base of ['/', '/atlas/']) {
      const files = pageSet({
        template: TEMPLATE,
        catalog: [testBikeEntry, testKettleEntry],
        origin: ORIGIN,
        base,
      });
      const home = files.find((file) => file.path === 'index.html')?.content ?? '';
      const bike = files.find((file) => file.path === 'items/test-bike/index.html')?.content ?? '';
      const missing = files.find((file) => file.path === '404.html')?.content ?? '';
      const prefix = base === '/' ? '' : '/atlas';
      const catalogPreload = `<link rel="preload" href="${prefix}/products/catalog.json" as="fetch" crossorigin />`;
      const bikePreload = `<link rel="preload" href="${prefix}/products/test-bike/bundle.json" as="fetch" crossorigin />`;

      expect(home.match(/rel="preload"/g)).toHaveLength(1);
      expect(home).toContain(catalogPreload);
      expect(home).not.toContain('/bundle.json');
      expect(bike.match(/rel="preload"/g)).toHaveLength(2);
      expect(bike).toContain(catalogPreload);
      expect(bike).toContain(bikePreload);
      expect(bike).not.toContain('products/test-kettle/bundle.json');
      expect(missing).not.toContain('rel="preload"');
    }
  });

  it('marks the not-found page noindex, with no canonical link and no item image', () => {
    const notFound = pageSet({
      template: TEMPLATE,
      catalog: [testBikeEntry],
      origin: ORIGIN,
      base: '/',
      hasShare: () => true,
    }).find((file) => file.path === '404.html');
    expect(notFound?.content).toContain('<meta name="robots" content="noindex" />');
    // The host serves this page for every unknown address, so it names no canonical page at all.
    expect(notFound?.content).not.toContain('rel="canonical"');
    expect(notFound?.content).not.toContain('og:image');
    expect(notFound?.content).toContain('<div id="root"></div>');
  });

  it('names a share image only for the files that exist', () => {
    const files = pageSet({
      template: TEMPLATE,
      catalog: [testBikeEntry, testKettleEntry],
      origin: ORIGIN,
      base: '/',
      hasShare: (name) => name === 'test-bike',
    });
    const bike = files.find((file) => file.path === 'items/test-bike/index.html')?.content ?? '';
    const kettle =
      files.find((file) => file.path === 'items/test-kettle/index.html')?.content ?? '';
    expect(bike).toContain(`og:image" content="${ORIGIN}/share/test-bike.png"`);
    expect(kettle).not.toContain('og:image"');
  });

  it('lists the front page and every item in the sitemap, with the revision date', () => {
    const files = pageSet({
      template: TEMPLATE,
      catalog: [testBikeEntry, testKettleEntry],
      origin: ORIGIN,
      base: '/atlas/',
    });
    const sitemap = files.find((file) => file.path === 'sitemap.xml')?.content ?? '';
    expect(sitemap).toContain(`<loc>${ORIGIN}/atlas/</loc>`);
    expect(sitemap).toContain(`<loc>${ORIGIN}/atlas/items/test-kettle/</loc>`);
    expect(sitemap).toContain(`<lastmod>${testBikeEntry.revised_at?.slice(0, 10) ?? ''}</lastmod>`);
    const robots = files.find((file) => file.path === 'robots.txt')?.content;
    expect(robots).toBe(robotsTxt(`${ORIGIN}/atlas/sitemap.xml`));
    expect(robots).toContain(`Sitemap: ${ORIGIN}/atlas/sitemap.xml`);
  });

  it('numbers the fixtures from their bundles, so the kettle is 098 whatever the catalog says', () => {
    expect(testKettleEntry.number).toBe(testKettleBundle.number);
    expect(testBikeEntry.number).toBe(testBikeBundle.number);
  });
});

describe('sitemapXml and publishedItems', () => {
  it('escapes every location and omits lastmod when there is none', () => {
    const xml = sitemapXml([
      { loc: `${ORIGIN}/a?x=1&y=2` },
      { loc: `${ORIGIN}/b`, lastmod: '2026-01-02' },
    ]);
    expect(xml).toContain('<loc>https://atlas.example.org/a?x=1&amp;y=2</loc></url>');
    expect(xml).toContain('<loc>https://atlas.example.org/b</loc><lastmod>2026-01-02</lastmod>');
  });

  it('puts unnumbered entries first, then by number, as scripts/sync_products.py does', () => {
    // sync_products.py sorts on (number or 0, id), so an entry without a number comes before every
    // numbered one. The catalogue is the same order in the page set and in the built catalog.json.
    const unnumbered = { ...testKettleEntry, id: 'legacy', number: undefined };
    expect(
      publishedItems([unnumbered, testBikeEntry, testKettleEntry]).map((entry) => entry.id),
    ).toEqual(['legacy', 'test-kettle', 'test-bike']);
  });
});
