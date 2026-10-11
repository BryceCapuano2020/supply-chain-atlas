import { readFileSync } from 'node:fs';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { catalogEntryOf } from '../src/test/fixtures/catalog';

import { firstItemId, gotoItem } from './helpers';

import type { CatalogEntry } from '../src/contract/schema';
import type { Bundle } from '../src/contract/types';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

interface CatalogRow {
  id: string;
  number: number;
  title: string;
  summary: string;
  revised_at: string;
}

/** The site's root as a path: `/`, or `/atlas-test/` in the sub-path project. Every address is checked against it. */
function rootPath(): string {
  const base = test.info().project.use.baseURL ?? 'http://localhost/';
  return new URL(base).pathname;
}

async function catalogRows(page: Page): Promise<CatalogRow[]> {
  const response = await page.request.get('products/catalog.json');
  expect(response.ok(), 'products/catalog.json answers 200').toBe(true);
  return (await response.json()) as CatalogRow[];
}

function decodeEntities(text: string): string {
  return text
    .replaceAll('&#39;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
}

/** The content of a `<meta>` tag found by its name or property, decoded from its attribute. */
function metaContent(html: string, key: string): string | undefined {
  const tags = html.match(/<meta\s[^>]*>/g) ?? [];
  for (const tag of tags) {
    if (tag.includes(`name="${key}"`) || tag.includes(`property="${key}"`)) {
      const content = /content="([^"]*)"/.exec(tag)?.[1];
      return content === undefined ? undefined : decodeEntities(content);
    }
  }
  return undefined;
}

test('the catalog lists every item in number order, and each row links to its item', async ({
  page,
}) => {
  const rows = [...(await catalogRows(page))].sort((a, b) => a.number - b.number);
  expect(rows.length).toBeGreaterThan(0);

  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1, name: 'Object studies' })).toBeVisible();
  for (const row of rows) {
    const link = page.getByRole('link', { name: `Explore ${row.title}`, exact: true });
    await expect(link).toHaveAttribute('href', `${rootPath()}items/${row.id}/`);
  }
  const hrefs = await page
    .getByRole('link', { name: /.+/ })
    .evaluateAll((links) =>
      links
        .map((link) => link.getAttribute('href') ?? '')
        .filter((href) => href.includes('/items/') && !href.includes('#')),
    );
  expect(hrefs).toEqual(rows.map((row) => `${rootPath()}items/${row.id}/`));
});

test('the featured study and its Explore action fit on the first phone screen', async ({
  page,
}) => {
  const id = await firstItemId(page);
  const entry = (await catalogRows(page)).find((row) => row.id === id);
  if (entry === undefined) {
    throw new Error(`catalog has no row for ${id}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1, name: 'Object studies' })).toBeVisible();
  await expect(page.getByRole('heading', { name: entry.title })).toBeInViewport();
  const cta = page.getByRole('link', { name: `Explore ${entry.title}`, exact: true });
  await expect(cta).toBeInViewport();
  const bottom = await cta.evaluate((element) => element.getBoundingClientRect().bottom);
  expect(bottom).toBeLessThanOrEqual(844);
});

test('an item opens from the catalog, and the browser back button returns to the catalog', async ({
  page,
}) => {
  const id = await firstItemId(page);
  const [row] = (await catalogRows(page)).filter((candidate) => candidate.id === id);
  await page.goto('./');
  await page.getByRole('link', { name: `Explore ${row?.title ?? id}`, exact: true }).click();

  // The journey writes its step into the hash once it has started, so the address may end with one.
  await expect(page).toHaveURL(new RegExp(`items/${id}/(#.*)?$`));
  await expect(page.getByRole('heading', { level: 1, name: row?.title ?? id })).toBeVisible();

  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'Object studies' })).toBeVisible();
  await expect(page).toHaveURL(new URL(rootPath(), page.url()).href);
});

test('an item address serves its own title, description, canonical, share tags and JSON-LD', async ({
  page,
}) => {
  const id = await firstItemId(page);
  const row = (await catalogRows(page)).find((candidate) => candidate.id === id);
  if (row === undefined) {
    throw new Error(`no catalog row for ${id}`);
  }

  // The raw HTML the host serves, read without running any script.
  const response = await page.request.get(`items/${id}/`);
  expect(response.status()).toBe(200);
  const html = await response.text();

  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1];
  expect(title, 'the item has a title').toContain(row.title);
  expect(title).toContain(`Field note ${String(row.number).padStart(3, '0')}`);
  expect(decodeEntities(title ?? '')).toBe(
    `${row.title} · Field note ${String(row.number).padStart(3, '0')} · Supply Chain Atlas`,
  );

  expect(metaContent(html, 'description')).toBe(row.summary);
  const canonical = /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1];
  expect(canonical, 'a canonical link').toBeDefined();
  expect(new URL(canonical ?? '').pathname).toBe(`${rootPath()}items/${id}/`);
  expect(metaContent(html, 'og:title')).toBe(
    title === undefined ? undefined : decodeEntities(title),
  );
  expect(metaContent(html, 'og:description')).toBe(row.summary);
  expect(metaContent(html, 'og:url')).toBe(canonical);
  expect(metaContent(html, 'og:type')).toBe('website');
  expect(metaContent(html, 'twitter:card')).toMatch(/^summary/);
  expect(metaContent(html, 'twitter:description')).toBe(row.summary);

  const jsonLd = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1];
  expect(jsonLd, 'a JSON-LD block').toBeDefined();
  const data = JSON.parse(jsonLd ?? '{}') as Record<string, unknown>;
  expect(data['@type']).toBe('Dataset');
  expect(data.name as string).toContain(row.title);
  expect(data.description).toBe(row.summary);
  expect(data.dateModified).toBe(row.revised_at);
  expect(data.isAccessibleForFree).toBe(true);
  expect(data).not.toHaveProperty('creator');
  const distribution = data.distribution as { contentUrl?: string };
  expect(distribution.contentUrl).toMatch(new RegExp(`products/${id}/bundle\\.json$`));

  // The same page, run in the browser, carries the same title.
  await gotoItem(page);
  await expect(page.getByRole('heading', { level: 1, name: row.title })).toBeVisible();
  expect(await page.title()).toBe(title === undefined ? '' : decodeEntities(title));
});

test('an unknown item shows the not-found page with a way back to the catalog', async ({
  page,
}) => {
  const response = await page.goto('items/no-such-item-here/');
  expect([200, 404]).toContain(response?.status());

  await expect(
    page.getByRole('heading', { level: 1, name: 'This page is not in the atlas.' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Back to the catalog' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Object studies' })).toBeVisible();
});

test('the old ?product= address moves to the item address', async ({ page }) => {
  const id = await firstItemId(page);
  await page.goto(`./?product=${id}#step=intro`);

  await expect(page).toHaveURL(new RegExp(`items/${id}/#step=intro$`));
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Supply Chain Atlas');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('the sitemap lists the catalog and every item, and robots.txt points to it', async ({
  page,
}) => {
  const rows = await catalogRows(page);
  const sitemap = await page.request.get('sitemap.xml');
  expect(sitemap.ok()).toBe(true);
  const locs = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (match) => new URL(match[1] ?? '').pathname,
  );
  expect(locs).toContain(rootPath());
  for (const row of rows) {
    expect(locs).toContain(`${rootPath()}items/${row.id}/`);
  }

  const robots = await page.request.get('robots.txt');
  expect(await robots.text()).toContain('sitemap.xml');
});

test('the catalog has no accessibility violations', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1, name: 'Object studies' })).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
});

test('the footer states what the site does not do, and every request stays on the site', async ({
  page,
}) => {
  const origin = new URL(test.info().project.use.baseURL ?? 'http://localhost/').origin;
  const hosts = new Set<string>();
  page.on('request', (request) => {
    hosts.add(new URL(request.url()).origin);
  });

  await gotoItem(page);
  await expect(page.getByRole('contentinfo')).toContainText('The site sets no cookies');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  expect([...hosts].filter((host) => host !== origin)).toEqual([]);
  expect(await page.context().cookies()).toEqual([]);
});

test('the catalog and an item show other fictional objects, with no change to the code', async ({
  page,
}) => {
  // The two fictional objects are the test fixtures: the bike, and the kettle that is a different kind of object.
  const bike = JSON.parse(
    readFileSync(new URL('../src/test/fixtures/test-bike.bundle.json', import.meta.url), 'utf8'),
  ) as Bundle;
  const kettle = JSON.parse(
    readFileSync(new URL('../src/test/fixtures/test-kettle.bundle.json', import.meta.url), 'utf8'),
  ) as Bundle;
  const bikeDrawing =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">' +
    '<g id="frame"><rect x="200" y="250" width="400" height="60"/></g>' +
    '<g id="wheelset"><circle cx="220" cy="420" r="90"/></g>' +
    '<g id="wheelset_rear"><circle cx="600" cy="420" r="90"/></g>' +
    '</svg>';
  const kettleDrawing =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480">' +
    '<g id="kettle-body"><rect x="200" y="200" width="240" height="200"/></g>' +
    '<g id="kettle-element"><rect x="250" y="380" width="140" height="30"/></g>' +
    '<g id="kettle-lid"><circle cx="320" cy="180" r="40"/></g>' +
    '<g id="kettle-cord"><rect x="460" y="300" width="80" height="20"/></g>' +
    '<g id="kettle-switch"><rect x="440" y="250" width="30" height="30"/></g>' +
    '</svg>';
  // The catalog entries are derived from the same bundles, so the numbers and titles agree with them.
  const catalog = [catalogEntryOf(kettle), catalogEntryOf(bike)];
  await page.route('**/products/catalog.json', (route) => route.fulfill({ json: catalog }));
  await page.route('**/products/test-bike/bundle.json', (route) => route.fulfill({ json: bike }));
  await page.route('**/products/test-kettle/bundle.json', (route) =>
    route.fulfill({ json: kettle }),
  );
  await page.route('**/products/*/illustration.svg', (route) =>
    route.fulfill({
      body: route.request().url().includes('test-kettle') ? kettleDrawing : bikeDrawing,
      contentType: 'image/svg+xml',
    }),
  );

  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1, name: 'Object studies' })).toBeVisible();
  const links = page.getByRole('link', { name: /^Explore Test (Bike|Kettle)$/ });
  await expect(links).toHaveCount(2);
  expect(await links.evaluateAll((items) => items.map((item) => item.textContent.trim()))).toEqual([
    expect.stringContaining('Test Kettle'),
    expect.stringContaining('Test Bike'),
  ]);

  await page.goto(`${rootPath()}items/test-kettle/`);
  await expect(page.getByRole('heading', { level: 1, name: 'Test Kettle' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Parts', exact: true })).toContainText(
    'Heating element',
  );
  await expect(
    page.getByRole('region', { name: 'Current step' }).getByText(/^\d{2} \/ \d{2}$/),
  ).toBeVisible();
  await expect(page).toHaveTitle('Test Kettle · Field note 098 · Supply Chain Atlas');
  await expect(page.getByRole('alert')).toHaveCount(0);

  expect(errors).toEqual([]);
});

/** Sixty fictional studies, four categories, built from the two fixtures so every field has a real shape. */
const CATEGORIES = ['Road bicycle', 'Coffee grinder', 'Trail shoe', 'Electric kettle'];

async function sixtyCatalog(page: Page): Promise<CatalogEntry[]> {
  const bike = JSON.parse(
    readFileSync(new URL('../src/test/fixtures/test-bike.bundle.json', import.meta.url), 'utf8'),
  ) as Bundle;
  const kettle = JSON.parse(
    readFileSync(new URL('../src/test/fixtures/test-kettle.bundle.json', import.meta.url), 'utf8'),
  ) as Bundle;
  const entries = Array.from({ length: 60 }, (_, index) => {
    const base = index % 2 === 0 ? catalogEntryOf(bike) : catalogEntryOf(kettle);
    const number = index + 1;
    return {
      ...base,
      id: `study-${String(number).padStart(2, '0')}`,
      number,
      title: `Study ${number} ${base.title}`,
      category: CATEGORIES[index % CATEGORIES.length] ?? 'Other',
      revised_at: `2026-03-${String(1 + ((index * 7) % 28)).padStart(2, '0')}T09:00:00Z`,
    };
  });
  await page.route('**/products/catalog.json', (route) => route.fulfill({ json: entries }));
  await page.route('**/products/study-*/illustration.svg', (route) =>
    route.fulfill({
      body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1400 800"><rect x="100" y="100" width="1200" height="600" fill="none" stroke="#24221e"/></svg>',
      contentType: 'image/svg+xml',
    }),
  );
  return entries;
}

test('sixty studies: the list loads few drawings before scrolling, and search, category and sort work by address', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const entries = await sixtyCatalog(page);
  const drawings: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('illustration.svg')) {
      drawings.push(request.url());
    }
  });

  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1, name: 'Object studies' })).toBeVisible();
  // Lazy loading: only the drawings near the first screen are asked for, not all sixty.
  await page.waitForLoadState('networkidle');
  expect(drawings.length).toBeLessThanOrEqual(8);

  // The search narrows the list, and its words are in the address.
  const search = page.getByRole('searchbox', { name: 'Search the studies' });
  await search.fill('grinder');
  await expect(page).toHaveURL(/[?&]q=grinder/);
  const grinders = entries.filter((entry) => entry.category === 'Coffee grinder').length;
  await expect(page.getByRole('status')).toHaveText(`Showing ${grinders} of 60 studies`);

  // Back to the full list, then the category filter.
  await search.fill('');
  await expect(page).not.toHaveURL(/[?&]q=/);
  await page.getByRole('button', { name: /^Trail shoe \d+$/ }).click();
  await expect(page).toHaveURL(/category=Trail\+shoe|category=Trail%20shoe/);
  await expect(page.getByRole('button', { name: /^Trail shoe \d+$/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('link', { name: /^Explore / })).toHaveCount(6);

  // Back returns to the view before the filter, and the address and the chips follow.
  await page.goBack();
  await expect(page.getByRole('button', { name: 'All studies' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page).not.toHaveURL(/category=/);

  // A reload restores the view from the address.
  await page.goto('./?category=Coffee+grinder');
  await expect(page.getByRole('button', { name: /^Coffee grinder \d+$/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.goto('./?sort=revised');
  await expect(page.getByRole('combobox', { name: 'Sort by' })).toHaveValue('revised');
});

test('sixty studies: the controls work from the keyboard, and the page has no accessibility violations', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await sixtyCatalog(page);
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1, name: 'Object studies' })).toBeVisible();

  const chip = page.getByRole('button', { name: /^Electric kettle \d+$/ });
  await chip.focus();
  await page.keyboard.press('Enter');
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/category=Electric/);

  const showAll = page.getByRole('button', { name: /Show all \d+ studies/ }).first();
  if (await showAll.count()) {
    await showAll.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Show fewer' }).first()).toBeVisible();
  }

  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
});
