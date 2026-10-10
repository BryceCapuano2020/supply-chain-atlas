import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { gotoItem } from './helpers';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** The axe rules that fail the build: every WCAG A and AA rule, with zero violations allowed. */
async function expectNoViolations(page: Page, state: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const summary = results.violations.map((violation) => `${violation.id}: ${violation.help}`);
  expect(summary, `axe violations in the ${state} state`).toEqual([]);
}

test.describe('axe scan of the product page', () => {
  test('the initial state has no violations', async ({ page }) => {
    await gotoItem(page, '#step=intro');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoViolations(page, 'initial');
  });

  test('a mid-journey part step has no violations', async ({ page }) => {
    await gotoItem(page, '#step=part-frame');
    await expect(page.getByRole('region', { name: 'Current step' })).toBeVisible();
    await expectNoViolations(page, 'mid-journey');
  });

  test('a part selected from the parts table, with its dossier in view, has no violations', async ({
    page,
  }) => {
    await gotoItem(page, '#step=intro');
    const parts = page.getByRole('region', { name: 'Parts index' });
    await parts.getByRole('button', { name: 'Wheelset' }).first().click();
    await expect(page.locator('#dossier h2')).toHaveText('Wheelset');
    await expect(page.locator('#dossier h2')).toBeInViewport();
    await expectNoViolations(page, 'part selected');
  });

  test('the open evidence drawer has no violations', async ({ page }) => {
    await gotoItem(page, '#step=part-frame');
    await page
      .getByRole('region', { name: 'The stage' })
      .getByRole('button', { name: 'See the evidence' })
      .click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expectNoViolations(page, 'drawer open');
  });
});
