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

async function openFrame(page: Page, aspect: string, width: number, height: number, t: number) {
  await page.setViewportSize({ width, height });
  await page.goto(`/items/${ITEM_ID}/?record=1&aspect=${aspect}&t=${t}`);
  await page.waitForSelector('[data-record-ready="true"]');
  // Fonts and the globe's first paint settle before a frame is read, so two reads of one time agree.
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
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
  for (let t = 4000; t <= 60000; t += 3000) {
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
    test('shows no chrome: no header, footer, stepper, controls or evidence button', async ({
      page,
    }) => {
      await openFrame(page, size.aspect, size.width, size.height, 15500);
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
      for (const [t, [low, high]] of [
        [0, size.title],
        [15500, size.body],
        [40000, size.closing],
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

    test('keeps the frame inside the viewport, with no horizontal or vertical overflow', async ({
      page,
    }) => {
      for (const t of [0, 15500, 33500, 40000]) {
        await openFrame(page, size.aspect, size.width, size.height, t);
        const fits = await page.evaluate(() => ({
          x: document.documentElement.scrollWidth <= window.innerWidth,
          y: document.documentElement.scrollHeight <= window.innerHeight,
        }));
        expect(fits, `t=${t}`).toEqual({ x: true, y: true });
      }
    });

    test('draws the same frame at three frozen times, every time it is drawn', async ({ page }) => {
      for (const t of [0, 15500, 40000]) {
        await openFrame(page, size.aspect, size.width, size.height, t);
        const first = await page.screenshot({ animations: 'disabled' });
        await page.waitForTimeout(300);
        const second = await page.screenshot({ animations: 'disabled' });
        expect(second.equals(first), `t=${t} is stable`).toBe(true);
      }
    });
  });
}
