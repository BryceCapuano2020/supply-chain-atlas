import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { bundleOf, firstItemId, firstPartHash, gotoItem, tracedParts } from './helpers';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** The axe rules that fail the build: every WCAG A and AA rule, with zero violations allowed. */
async function expectNoViolations(page: Page, state: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const summary = results.violations.map((violation) => `${violation.id}: ${violation.help}`);
  expect(summary, `axe violations in the ${state} state`).toEqual([]);
}

test.describe('the first focus stops of an item page', () => {
  test('the skip links come first, in order: the journey controls, then the parts table', async ({
    page,
  }) => {
    await gotoItem(page, '#step=intro');
    // The skeleton has the same skip links, but the app replaces it once it has loaded, so the first Tab
    // waits for the app: a focus on the skeleton's link would be lost when the skeleton is removed.
    await expect(page.getByRole('region', { name: 'The stage' })).toBeVisible();
    // The sections below are lazy chunks. A chunk that lands after the skip link is used moves the layout under
    // the scroll, so the test waits for the page to go quiet before it uses the link.
    await page.waitForLoadState('networkidle');
    await page.keyboard.press('Tab');
    const first = page.getByRole('link', { name: 'Skip to the journey controls' });
    await expect(first).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to the parts table' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#parts')).toBeInViewport({ ratio: 0.1 });
  });
});

test.describe('axe scan of the product page', () => {
  test('the initial state has no violations', async ({ page }) => {
    await gotoItem(page, '#step=intro');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoViolations(page, 'initial');
  });

  test('the phone header retains its visible labels in accessible names', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoItem(page, '#step=intro');
    await expect(page.getByRole('region', { name: 'Current finding' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expectNoViolations(page, 'phone initial');
  });

  test('a mid-journey part step has no violations', async ({ page }) => {
    await gotoItem(page, await firstPartHash(page));
    await expect(page.getByRole('region', { name: 'Current finding' })).toBeVisible();
    await expectNoViolations(page, 'mid-journey');
  });

  test('a part selected from the parts table, with its dossier in view, has no violations', async ({
    page,
  }) => {
    await gotoItem(page, '#step=intro');
    const traced = tracedParts(await bundleOf(page, await firstItemId(page)));
    const part = traced[traced.length - 1];
    test.skip(part === undefined, 'the item traces no part');
    const parts = page.getByRole('region', { name: 'Parts', exact: true });
    await parts
      .getByRole('button', { name: part?.label ?? '' })
      .first()
      .click();
    await expect(page.locator('#dossier h2')).toHaveText(part?.label ?? '');
    await expect(page.locator('#dossier h2')).toBeInViewport();
    await expectNoViolations(page, 'part selected');
  });

  test('the open evidence drawer has no violations', async ({ page }) => {
    await gotoItem(page, await firstPartHash(page));
    await page
      .getByRole('region', { name: 'The stage' })
      .getByRole('button', { name: 'View evidence' })
      .click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expectNoViolations(page, 'drawer open');
  });
});
