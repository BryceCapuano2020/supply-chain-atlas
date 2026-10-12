import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import {
  bundleOf,
  currentStepId,
  gotoItem,
  nextReaderButton,
  readerControlsFit,
  tracedParts,
} from './helpers';
import { builtCatalogIds, FIXTURE_ITEMS, serveFixtureItems } from './items';

/*
 * The multi-item run. Every item the build made, and the two fictional fixtures, each go through the same checks:
 * the catalog lists it and opens it, its addresses route, its page loads, its controls fit, and it has no
 * accessibility violations. Each item's title, parts and step addresses come from its own bundle, so the same
 * checks hold for any item of any kind.
 */
const ITEM_IDS = [...builtCatalogIds(), ...FIXTURE_ITEMS.map((item) => item.id)];
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoViolations(page: Page, state: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const summary = results.violations.map((violation) => `${violation.id}: ${violation.help}`);
  expect(summary, `axe violations for ${state}`).toEqual([]);
}

for (const id of ITEM_IDS) {
  test.describe(`item ${id}`, () => {
    test.beforeEach(async ({ page }) => {
      await serveFixtureItems(page);
    });

    test('the catalog lists the item under its title, and its link opens the item page', async ({
      page,
    }) => {
      const title = (await bundleOf(page, id)).title;
      await page.goto('./');
      await expect(page.getByRole('heading', { level: 1, name: 'Object studies' })).toBeVisible();
      await page.getByRole('link', { name: `Explore ${title}`, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`items/${id}/(#step=intro)?$`));
      await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
      await expect(page.getByRole('alert')).toHaveCount(0);
    });

    test('the item address and the old ?product= address both open the item at its first step', async ({
      page,
    }) => {
      await gotoItem(page, '', id);
      await expect(page.getByRole('region', { name: 'The stage' })).toBeVisible();
      await page.goto(`./?product=${id}#step=intro`);
      await expect(page).toHaveURL(new RegExp(`items/${id}/#step=intro$`));
      await expect(page.getByRole('alert')).toHaveCount(0);
    });

    test('the page loads without errors and the reader can move to a finding', async ({ page }) => {
      const errors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') {
          errors.push(message.text());
        }
      });
      page.on('pageerror', (error) => errors.push(error.message));
      await gotoItem(page, '#step=intro', id);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('alert')).toHaveCount(0);
      const initial = await currentStepId(page);
      await nextReaderButton(page).click();
      await expect.poll(() => currentStepId(page)).not.toBe(initial);
      expect(errors).toEqual([]);
    });

    test('the compact reader controls fit at 1440, 1280 and 1024 wide', async ({ page }) => {
      const [first] = tracedParts(await bundleOf(page, id));
      test.skip(first === undefined, 'the item traces no part');
      for (const [width, height] of [
        [1440, 900],
        [1280, 720],
        [1024, 768],
      ] as const) {
        await page.setViewportSize({ width, height });
        await gotoItem(page, `#step=part-${first?.nodeId ?? ''}`, id);
        await expect(page.getByRole('region', { name: 'The stage' })).toBeVisible();
        const fit = await readerControlsFit(page);
        expect(fit.scrollWidth, `${width}x${height} scroll width`).toBe(fit.clientWidth);
        expect(fit.outside).toEqual([]);
        expect(fit.shortTargets).toEqual([]);
        expect(fit.targets).toBeGreaterThan(0);
      }
    });

    test('the intro and a traced part have no accessibility violations', async ({ page }) => {
      const [first] = tracedParts(await bundleOf(page, id));
      await gotoItem(page, '#step=intro', id);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectNoViolations(page, 'the intro');
      test.skip(first === undefined, 'the item traces no part');
      await gotoItem(page, `#step=part-${first?.nodeId ?? ''}`, id);
      await expect(page.getByRole('region', { name: 'Current finding' })).toBeVisible();
      await expectNoViolations(page, 'a traced part');
    });
  });
}
