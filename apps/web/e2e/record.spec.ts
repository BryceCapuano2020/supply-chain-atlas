import { expect, test, type Page } from '@playwright/test';

import { builtCatalogIds } from './items';

/*
 * The recording composition, at the two sizes it is composed for. A frame is read at a frozen time (`t`), so
 * each check sees the same frame every run. The item is the first in the built catalog, so nothing here names an
 * item, its parts or its sentences: the checks read the frame the page draws.
 */
const ITEM_ID = builtCatalogIds()[0] ?? '';

const SIZES = [
  {
    aspect: '16x9',
    width: 1920,
    height: 1080,
    title: [116, 124],
    body: [66, 70],
    closing: [52, 56],
  },
  {
    aspect: '4x5',
    width: 1080,
    height: 1350,
    title: [100, 108],
    body: [58, 62],
    closing: [48, 52],
  },
] as const;

const SITES_SENTENCE = /^(One|[A-Z][a-z]+|\d+) .+ sites? (is|are) on record\. No source says /;

test('record preview has playback controls and a full accessible transcript', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/items/${ITEM_ID}/?record=1&t=15500`);
  await page.waitForSelector('[data-record-ready="true"]');
  const toolbar = page.getByRole('navigation', { name: 'Recording preview controls' });
  await expect(toolbar).toBeVisible();
  await expect(toolbar.getByRole('button', { name: 'Play recording' })).toBeVisible();
  const initialBeat = await page.locator('main').getAttribute('data-beat');
  await page.waitForTimeout(150);
  await expect(page.locator('main')).toHaveAttribute('data-beat', initialBeat ?? '');
  await expect(toolbar.getByRole('slider', { name: 'Scrub recording' })).toBeVisible();
  await expect(toolbar.getByLabel('Recording aspect ratio')).toBeVisible();
  await expect(toolbar.getByRole('link', { name: 'Back to study' })).toHaveAttribute(
    'href',
    `/items/${ITEM_ID}/`,
  );
  await expect(page.getByRole('region', { name: 'Recording transcript' })).toContainText(
    'Explore the evidence for each part.',
  );
  const slider = toolbar.getByRole('slider', { name: 'Scrub recording' });
  await slider.focus();
  await slider.press('End');
  await expect(page.locator('main')).toHaveAttribute('data-beat', 'closing');
  await expect(page.locator('[data-kind="closing"]')).toHaveCSS('opacity', '1');
  await toolbar.getByRole('button', { name: 'Play recording' }).click();
  await expect(toolbar.getByRole('button', { name: 'Pause recording' })).toBeVisible();
  await toolbar.getByRole('combobox', { name: 'Recording aspect ratio' }).selectOption('4x5');
  await expect(page.locator('main')).toHaveAttribute('data-aspect', '4x5');
});

test('normal record preview starts still and moves only after explicit Play', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/items/${ITEM_ID}/?record=1`);
  const toolbar = page.getByRole('navigation', { name: 'Recording preview controls' });
  await expect(toolbar.getByRole('button', { name: 'Play recording' })).toBeVisible();
  await expect(page.locator('main')).toHaveAttribute('data-beat', 'title');
  await page.waitForTimeout(250);
  await expect(page.locator('main')).toHaveAttribute('data-beat', 'title');
  await toolbar.getByRole('button', { name: 'Play recording' }).click();
  await expect(toolbar.getByRole('button', { name: 'Pause recording' })).toBeVisible();
});

test('record preview remains manually playable when reduced motion is preferred', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/items/${ITEM_ID}/?record=1`);
  const toolbar = page.getByRole('navigation', { name: 'Recording preview controls' });
  await expect(toolbar.getByRole('button', { name: 'Play recording' })).toBeVisible();
});

async function openFrame(page: Page, aspect: string, width: number, height: number, t: number) {
  await page.setViewportSize({ width, height });
  await page.goto(`/items/${ITEM_ID}/?record=1&aspect=${aspect}&t=${t}&capture=1`);
  await page.waitForSelector('[data-record-ready="true"]');
  // Fonts and the globe's first paint settle before a frame is read, so two reads of one time agree.
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
}

async function timelineMarks(page: Page, aspect: string, width: number, height: number) {
  await openFrame(page, aspect, width, height, 0);
  const main = page.locator('main');
  const [end, whoStart, chainStart, closingStart] = await Promise.all(
    ['data-end', 'data-who-start', 'data-chain-start', 'data-closing-start'].map((attribute) =>
      main.getAttribute(attribute),
    ),
  );
  return {
    end: Number(end),
    whoStart: Number(whoStart),
    chainStart: Number(chainStart),
    closingStart: Number(closingStart),
  };
}

/**
 * The first frame whose beat is a "who makes it" beat with a globe: the one that states candidate sites. The beats
 * come in order after the title and the exploded view, so the frames are probed in turn, and the probe stops at the
 * first one that shows them. Null when no frame does.
 */
async function sitesFrame(
  page: Page,
  aspect: string,
  width: number,
  height: number,
): Promise<{ t: number; statement: string } | null> {
  const { end } = await timelineMarks(page, aspect, width, height);
  for (let t = 0; t <= end; t += 3000) {
    await openFrame(page, aspect, width, height, t);
    const beat = (await page.locator('[data-beat]').first().getAttribute('data-beat')) ?? '';
    const figure = await page.locator('[data-figure]').first().getAttribute('data-figure');
    if (beat.startsWith('who-') && figure === 'globe') {
      return {
        t,
        statement: (await page.locator('[class*="statement"]').first().textContent()) ?? '',
      };
    }
  }
  return null;
}
for (const size of SIZES) {
  test.describe(`recording at ${size.aspect}`, () => {
    test('waits for the lazy chain diagram before marking a frame ready', async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(`/items/${ITEM_ID}/?record=1&aspect=${size.aspect}&t=0&capture=1`);
      await page.waitForSelector('[data-record-ready="true"]');
      const chainStart = await page.locator('main').getAttribute('data-chain-start');
      expect(chainStart).not.toBeNull();

      let releaseChunk: (() => void) | undefined;
      let requestedChunk: (() => void) | undefined;
      const chunkGate = new Promise<void>((resolve) => {
        releaseChunk = resolve;
      });
      const chunkRequested = new Promise<void>((resolve) => {
        requestedChunk = resolve;
      });
      const chunkRoute = '**/assets/ChainDiagram-*.js';
      await page.route(chunkRoute, async (route) => {
        const response = await route.fetch();
        requestedChunk?.();
        await chunkGate;
        await route.fulfill({ response });
      });

      try {
        await page.goto(
          `/items/${ITEM_ID}/?record=1&aspect=${size.aspect}&t=${chainStart}&capture=1`,
        );
        await chunkRequested;
        await expect(page.locator('main')).toHaveAttribute('data-beat', /^chain-/);
        await expect(page.locator('main')).toHaveAttribute('data-record-ready', 'false');
        releaseChunk?.();
        await expect(page.locator('main')).toHaveAttribute('data-record-ready', 'true');
        await expect(page.locator('[data-figure="chain"] [role="group"]')).toBeVisible();
      } finally {
        releaseChunk?.();
        await page.unroute(chunkRoute);
      }
    });

    test('shows no chrome: no header, footer, reader controls or evidence button', async ({
      page,
    }) => {
      const times = await timelineMarks(page, size.aspect, size.width, size.height);
      await openFrame(page, size.aspect, size.width, size.height, times.whoStart);
      await expect(page.locator('header, footer, nav')).toHaveCount(0);
      await expect(
        page.getByRole('button', { name: /play|pause|next|previous|evidence/i }),
      ).toHaveCount(0);
      await expect(page.locator('[aria-label="Steps"]')).toHaveCount(0);
    });

    test('sets each statement in the size its composition states, by the kind of its card', async ({
      page,
    }) => {
      // The title card states the title large; a beat's statement is the body size; the closing card is between.
      const times = await timelineMarks(page, size.aspect, size.width, size.height);
      for (const [t, [low, high]] of [
        [0, size.title],
        [times.whoStart, size.body],
        [times.closingStart, size.closing],
      ] as const) {
        await openFrame(page, size.aspect, size.width, size.height, t);
        const px = await page
          .locator('[class*="statement"]')
          .first()
          .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
        expect(px, `statement at ${t} ms`).toBeGreaterThanOrEqual(low);
        expect(px, `statement at ${t} ms`).toBeLessThanOrEqual(high);
      }
    });

    test('states the candidate sites of the first part that has any, in the sentence the page uses', async ({
      page,
    }) => {
      const frame = await sitesFrame(page, size.aspect, size.width, size.height);
      test.skip(frame === null, 'no traced part has a candidate site to state');
      expect(frame?.statement).toMatch(SITES_SENTENCE);
      expect(frame?.statement).not.toMatch(/operat/);
    });

    test('names every co-located candidate site on the map', async ({ page }) => {
      const frame = await sitesFrame(page, size.aspect, size.width, size.height);
      test.skip(frame === null, 'no traced part has a candidate site to show');
      const globe = page.locator('[data-figure="globe"]');
      const coLocatedName = globe.getByText('Pekan Nanas / Singapore', { exact: true });
      await expect(coLocatedName).toBeVisible();
      await expect(globe.getByText(/Pekan Nanas \+\d+/)).toHaveCount(0);
    });

    test('fits the preview at compact sizes and keeps controls in reach', async ({ page }) => {
      for (const viewport of [
        { width: 800, height: 1000 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(viewport);
        await page.goto(`/items/${ITEM_ID}/?record=1&aspect=${size.aspect}&t=0`);
        await page.waitForSelector('[data-record-ready="true"]');
        const whoStart = await page.locator('main').getAttribute('data-who-start');
        expect(whoStart).not.toBeNull();
        await page.goto(`/items/${ITEM_ID}/?record=1&aspect=${size.aspect}&t=${whoStart}`);
        await page.waitForSelector('[data-record-ready="true"]');

        const geometry = await page.evaluate(() => {
          const rect = (selector: string) => {
            const element = document.querySelector(selector);
            if (!(element instanceof HTMLElement)) return null;
            const box = element.getBoundingClientRect();
            return {
              left: box.left,
              top: box.top,
              right: box.right,
              bottom: box.bottom,
              width: box.width,
              height: box.height,
            };
          };
          const composition = document.querySelector('[data-composition]');
          const mapLabel = document.querySelector('[data-figure="globe"] [class*="labels"] > *');
          return {
            viewport: { width: window.innerWidth, height: window.innerHeight },
            composition: rect('[data-composition]'),
            figures: rect('[data-figure="globe"]'),
            globe: rect('[data-figure="globe"] > [class*="globe"]'),
            caption: rect('[data-kind="who"] [class*="caption"]'),
            statement: rect('[data-kind="who"] [class*="statement"]'),
            locator: rect('[data-record-locator]'),
            compositionScale:
              composition === null
                ? null
                : Number(
                    getComputedStyle(composition).getPropertyValue('--record-composition-scale'),
                  ),
            mapLabelFont:
              mapLabel === null ? null : Number.parseFloat(getComputedStyle(mapLabel).fontSize),
            controls: Array.from(
              document.querySelectorAll(
                '[aria-label="Recording preview controls"] button, [aria-label="Recording preview controls"] input, [aria-label="Recording preview controls"] select, [aria-label="Recording preview controls"] a',
              ),
            ).map((element) => {
              const box = element.getBoundingClientRect();
              return {
                left: box.left,
                top: box.top,
                right: box.right,
                bottom: box.bottom,
                height: box.height,
              };
            }),
          };
        });

        expect(geometry.composition).not.toBeNull();
        expect(geometry.figures).not.toBeNull();
        expect(geometry.globe).not.toBeNull();
        expect(geometry.caption).not.toBeNull();
        expect(geometry.statement).not.toBeNull();
        if (
          geometry.composition === null ||
          geometry.figures === null ||
          geometry.globe === null ||
          geometry.caption === null ||
          geometry.statement === null ||
          geometry.locator === null ||
          geometry.compositionScale === null ||
          geometry.mapLabelFont === null
        ) {
          const missing = [
            geometry.composition === null && 'composition',
            geometry.figures === null && 'figures',
            geometry.globe === null && 'globe',
            geometry.caption === null && 'caption',
            geometry.statement === null && 'statement',
            geometry.locator === null && 'locator',
            geometry.compositionScale === null && 'composition scale',
            geometry.mapLabelFont === null && 'map label',
          ].filter(Boolean);
          throw new Error(`Responsive composition measurements missing: ${missing.join(', ')}`);
        }
        expect(geometry.composition.left).toBeGreaterThanOrEqual(-0.5);
        expect(geometry.composition.top).toBeGreaterThanOrEqual(-0.5);
        expect(geometry.composition.right).toBeLessThanOrEqual(viewport.width + 0.5);
        expect(geometry.composition.bottom).toBeLessThanOrEqual(viewport.height + 0.5);
        expect(geometry.globe.width).toBeGreaterThan(60);
        expect(geometry.globe.height).toBeGreaterThan(60);
        expect(geometry.locator.height).toBeCloseTo(100 * geometry.compositionScale, 0);
        expect(geometry.mapLabelFont).toBeCloseTo(15.75 * geometry.compositionScale, 0);
        expect(geometry.figures.bottom).toBeLessThanOrEqual(geometry.caption.top + 1);
        expect(geometry.statement.right).toBeLessThanOrEqual(geometry.caption.right + 1);
        expect(geometry.statement.bottom).toBeLessThanOrEqual(geometry.caption.bottom + 1);
        expect(geometry.controls.length).toBe(4);
        for (const control of geometry.controls) {
          expect(control.left).toBeGreaterThanOrEqual(-0.5);
          expect(control.top).toBeGreaterThanOrEqual(-0.5);
          expect(control.right).toBeLessThanOrEqual(viewport.width + 0.5);
          expect(control.bottom).toBeLessThanOrEqual(viewport.height + 0.5);
          expect(control.height).toBeGreaterThanOrEqual(44);
        }
        const toolbar = page.getByRole('navigation', { name: 'Recording preview controls' });
        await toolbar.getByRole('button', { name: 'Play recording' }).click();
        await expect(toolbar.getByRole('button', { name: 'Pause recording' })).toBeVisible();
      }
    });

    test('keeps the frame inside the viewport, with no horizontal or vertical overflow', async ({
      page,
    }) => {
      const times = await timelineMarks(page, size.aspect, size.width, size.height);
      for (const t of [0, times.whoStart, times.chainStart, times.closingStart]) {
        await openFrame(page, size.aspect, size.width, size.height, t);
        const fits = await page.evaluate(() => ({
          x: document.documentElement.scrollWidth <= window.innerWidth,
          y: document.documentElement.scrollHeight <= window.innerHeight,
        }));
        expect(fits, `t=${t}`).toEqual({ x: true, y: true });
      }
    });

    test('draws the same frame at three frozen times, every time it is drawn', async ({ page }) => {
      const times = await timelineMarks(page, size.aspect, size.width, size.height);
      for (const t of [0, times.whoStart, times.closingStart]) {
        await openFrame(page, size.aspect, size.width, size.height, t);
        const first = await page.screenshot({ animations: 'disabled' });
        await page.waitForTimeout(300);
        const second = await page.screenshot({ animations: 'disabled' });
        expect(second.equals(first), `t=${t} is stable`).toBe(true);
      }
    });
  });
}
