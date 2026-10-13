import { expect, test, type Page } from '@playwright/test';

import { firstItemId, gotoItem } from './helpers';

test('a study starts independent downloads together and reuses its data preload', async ({
  page,
}) => {
  const id = await firstItemId(page);
  let bundleRequests = 0;
  let validatorRequests = 0;
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith(`/products/${id}/bundle.json`)) {
      bundleRequests += 1;
    }
    if (/\/assets\/validate-[^/]+\.js$/.test(path)) validatorRequests += 1;
  });
  let releaseCatalog: () => void = () => undefined;
  const catalogGate = new Promise<void>((resolve) => {
    releaseCatalog = resolve;
  });
  let releaseBundle: () => void = () => undefined;
  const bundleGate = new Promise<void>((resolve) => {
    releaseBundle = resolve;
  });
  await page.route('**/products/catalog.json', async (route) => {
    await catalogGate;
    await route.continue();
  });
  await page.route(`**/products/${id}/bundle.json`, async (route) => {
    await bundleGate;
    await route.continue();
  });
  try {
    await page.goto(`items/${id}/`, { waitUntil: 'domcontentloaded' });
    await expect
      .poll(() => bundleRequests, { message: 'bundle begins before catalog resolves' })
      .toBe(1);
    releaseCatalog();
    await expect
      .poll(() => validatorRequests, { message: 'checker begins before bundle resolves' })
      .toBe(1);
  } finally {
    releaseCatalog();
    releaseBundle();
  }
  await expect(page.getByRole('region', { name: 'Current finding' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(bundleRequests, 'the app reuses the preloaded response').toBe(1);
});

test('the catalog lists the real item, and the item page loads without the error state', async ({
  page,
}) => {
  await page.goto('./');
  await expect(page.getByRole('banner').getByText('Supply Chain Atlas')).toBeVisible();

  const id = await firstItemId(page);
  const entries = await page.evaluate(async () => {
    const response = await fetch(new URL('products/catalog.json', document.baseURI));
    if (!response.ok) {
      throw new Error(`products/catalog.json returned ${response.status}`);
    }
    return (await response.json()) as { id: string; title: string }[];
  });
  const first = entries.find((entry) => entry.id === id);
  if (first === undefined) {
    throw new Error('the first item is not in products/catalog.json');
  }
  await expect(
    page.getByRole('link', { name: `Explore ${first.title}`, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);

  await gotoItem(page);
  await expect(page.getByRole('heading', { level: 1, name: first.title })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a link to a step that does not exist opens the opening orientation without error', async ({
  page,
}) => {
  await gotoItem(page, '#step=no-such-step');
  await expect(page.getByRole('region', { name: 'Current finding' })).toContainText(
    'Explore the parts',
  );
  await expect(page.getByRole('button', { name: 'Play' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pause' })).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

/** The HTML escaping the build applies to a title or a summary, so the raw HTML can be searched for it. */
function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

interface FirstEntry {
  id: string;
  title: string;
  summary?: string;
  subtitle: string;
}

async function firstEntry(page: Page): Promise<FirstEntry> {
  const id = await firstItemId(page);
  const response = await page.request.get('products/catalog.json');
  const entries = (await response.json()) as FirstEntry[];
  const entry = entries.find((candidate) => candidate.id === id);
  if (entry === undefined) {
    throw new Error(`the first item ${id} is not in products/catalog.json`);
  }
  return entry;
}

/** The part of the HTML from #root to the end of the body: the markup the build wrote before any script ran. */
function rootOf(html: string): string {
  const start = html.indexOf('<div id="root">');
  const end = html.indexOf('</body>');
  return start < 0 || end < start ? '' : html.slice(start, end);
}

test.describe('the pages carry their text before the script runs', () => {
  test('the raw HTML of the home page and of an item holds its title and summary', async ({
    page,
  }) => {
    const entry = await firstEntry(page);
    const summary = entry.summary ?? entry.subtitle;

    // The request does not run JavaScript, so anything found here is in the file the host serves.
    const home = rootOf(await (await page.request.get('./')).text());
    expect(home).toContain('Supply Chain Atlas');
    expect(home).toContain(escapeHtml(entry.title));

    const item = rootOf(await (await page.request.get(`items/${entry.id}/`)).text());
    expect(item).toContain(escapeHtml(entry.title));
    expect(item).toContain(escapeHtml(summary));
    expect(item).toContain(escapeHtml(entry.subtitle));
  });

  const cases: [string, (page: Page) => Promise<string>][] = [
    ['the home page', () => Promise.resolve('./')],
    ['an item', gotoPath],
  ];
  const sizes = [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ];
  for (const [name, addressOf] of cases) {
    for (const size of sizes) {
      test(`${name} at ${size.width} by ${size.height} does not move on load`, async ({ page }) => {
        await page.setViewportSize(size);
        const address = await addressOf(page);
        await page.addInitScript(() => {
          const shifts: { total: number; entries: unknown[] } = { total: 0, entries: [] };
          Object.assign(window, { __layoutShift: shifts });
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries() as (PerformanceEntry & {
              hadRecentInput: boolean;
              value: number;
              sources?: {
                node?: Node | null;
                previousRect: DOMRectReadOnly;
                currentRect: DOMRectReadOnly;
              }[];
            })[]) {
              if (!entry.hadRecentInput) {
                shifts.total += entry.value;
                shifts.entries.push({
                  value: entry.value,
                  sources: entry.sources?.map((source) => ({
                    node:
                      source.node instanceof HTMLElement
                        ? `${source.node.tagName.toLowerCase()}${source.node.id ? `#${source.node.id}` : ''}.${source.node.className.slice(0, 100)}`
                        : source.node?.nodeName,
                    previousRect: {
                      x: source.previousRect.x,
                      y: source.previousRect.y,
                      width: source.previousRect.width,
                      height: source.previousRect.height,
                    },
                    currentRect: {
                      x: source.currentRect.x,
                      y: source.currentRect.y,
                      width: source.currentRect.width,
                      height: source.currentRect.height,
                    },
                  })),
                });
              }
            }
          }).observe({ type: 'layout-shift', buffered: true });
        });
        await page.goto(address);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.locator('#preboot')).toHaveCount(0);
        await page.waitForLoadState('networkidle');
        const shift = await page.evaluate(
          () =>
            (window as unknown as { __layoutShift: { total: number; entries: unknown[] } })
              .__layoutShift,
        );
        expect(
          shift.total,
          `layout shift on ${address}: ${JSON.stringify(shift.entries)}`,
        ).toBeLessThan(0.02);
      });
    }
  }
});

test('an old ?product= address moves to the study through the deferred external script', async ({
  page,
}) => {
  const id = await firstItemId(page);
  // The redirect is an external deferred script in the head, permitted by the site's CSP.
  const home = await (await page.request.get('./')).text();
  expect(home).toMatch(/<script defer src="[^"]*legacy-route\.js"><\/script>/);

  await page.goto(`./?product=${id}&record=0#step=intro`);
  await expect(page).toHaveURL(new RegExp(`items/${id}/\\?record=0#step=intro$`));
  await expect(page.getByRole('alert')).toHaveCount(0);
});

/** The address of the first item's page, under the base path. */
async function gotoPath(page: Page): Promise<string> {
  return `items/${await firstItemId(page)}/`;
}
