import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, type Page } from '@playwright/test';

/*
 * The recording composition, at the two sizes it is composed for. A frame is read at a frozen time (`t`), so
 * each check sees the same frame every run.
 */
const BUNDLE = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../data/products/xlab-rs7/bundle.json',
);
const bundle = JSON.parse(readFileSync(BUNDLE, 'utf8')) as {
  nodes: { id: string; label: string; kind: string }[];
  edges: { relationship: string; source: string; target: string }[];
};

const SIZES = [
  { aspect: '16x9', width: 1920, height: 1080, range: [56, 72] },
  { aspect: '4x5', width: 1080, height: 1350, range: [64, 84] },
] as const;

const NUMBER_WORDS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
];

/** The candidate sites of the frame: the facilities its makers operate, by the same rule the page uses. */
function frameSites(): { maker: string; count: number } {
  const makers = bundle.edges
    .filter((edge) => edge.relationship === 'makes' && edge.target === 'frame')
    .map((edge) => edge.source);
  const sites = new Set(
    bundle.edges
      .filter((edge) => edge.relationship === 'operates_site' && makers.includes(edge.target))
      .map((edge) => edge.source),
  );
  const maker = bundle.nodes.find((node) => node.id === makers[0]);
  return { maker: maker?.label ?? '', count: sites.size };
}

async function openFrame(page: Page, aspect: string, width: number, height: number, t: number) {
  await page.setViewportSize({ width, height });
  await page.goto(`/items/xlab-rs7/?record=1&aspect=${aspect}&t=${t}`);
  await page.waitForSelector('[data-record-ready="true"]');
  // Fonts and the globe's first paint settle before a frame is read, so two reads of one time agree.
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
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

    test('sets the statement in the size its composition states', async ({ page }) => {
      await openFrame(page, size.aspect, size.width, size.height, 0);
      const px = await page
        .locator('[class*="statement"]')
        .first()
        .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
      expect(px).toBeGreaterThanOrEqual(size.range[0]);
      expect(px).toBeLessThanOrEqual(size.range[1]);
    });

    test('states the candidate sites of the first traced part, with its maker and the count', async ({
      page,
    }) => {
      await openFrame(page, size.aspect, size.width, size.height, 15500);
      const statement = (await page.locator('[class*="statement"]').first().textContent()) ?? '';
      const { maker, count } = frameSites();
      expect(maker).not.toBe('');
      expect(statement).toContain(maker);
      expect(statement).toContain(`operates ${NUMBER_WORDS[count]} plant`);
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
