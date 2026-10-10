import { expect, test, type Page } from '@playwright/test';

import { gotoItem } from './helpers';

/** The page's height in CSS pixels, once the stage and the sections have laid out. */
async function pageHeight(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollHeight);
}

function partsRegion(page: Page) {
  return page.getByRole('region', { name: 'Parts', exact: true });
}

function dossierHeading(page: Page) {
  return page.locator('#dossier h2');
}

test('the parts table sorts by part name from its header, and marks the sorted column', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  const table = partsRegion(page).getByRole('table');
  // The header's name changes when it is sorted ("Part, sorted ..."), so it is found by its column, which
  // is the second one: the number column comes first.
  const partHeader = table.getByRole('columnheader').nth(1);
  await partHeader.getByRole('button', { name: /^Part/ }).click();
  await expect(partHeader).toHaveAttribute('aria-sort', 'ascending');

  const names = await table
    .locator('tbody tr th[scope="row"]')
    .evaluateAll((rows) => rows.map((row) => row.textContent.replace('in depth', '').trim()));
  expect(names.length).toBeGreaterThan(1);
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));

  await partHeader.getByRole('button', { name: /^Part/ }).click();
  await expect(partHeader).toHaveAttribute('aria-sort', 'descending');
});

test('the open-questions column sorts most first, and the count is read as a number', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  const table = partsRegion(page).getByRole('table');
  const openHeader = table.getByRole('columnheader', { name: /Open questions/ });
  await openHeader.getByRole('button', { name: /Open questions/ }).click();
  await expect(openHeader).toHaveAttribute('aria-sort', 'descending');

  const counts = await table
    .locator('tbody tr td:nth-child(6)')
    .evaluateAll((cells) => cells.map((cell) => Number.parseInt(cell.textContent, 10)));
  expect(counts.length).toBeGreaterThan(1);
  expect(counts).toEqual([...counts].sort((a, b) => b - a));
});

test('choosing a part in the table opens its dossier and brings it into view', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  await partsRegion(page)
    .getByRole('button', { name: /^Frame/ })
    .first()
    .click();
  await expect(dossierHeading(page)).toHaveText('Frame');
  await expect(dossierHeading(page)).toBeInViewport();

  await partsRegion(page)
    .getByRole('button', { name: /^Tires/ })
    .first()
    .click();
  await expect(dossierHeading(page)).toHaveText('Tires');
  // Tires has no maker in the study, and the dossier says so in one line.
  await expect(page.locator('#dossier')).toContainText(
    'No maker is recorded upstream of this part.',
  );
});

test('a value in the disagreements matrix opens the statement behind it in the drawer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  const matrix = page.getByRole('region', { name: 'Where the sources disagree' });
  await matrix
    .getByRole('button', { name: /^View evidence: the Frame's .* in Sports Basement$/ })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { level: 2, name: /Sports Basement/ })).toBeVisible();
  await expect(dialog.getByText('Toray T-700', { exact: false }).first()).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('the sources list shows five per kind, and "Show all" reveals the rest', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  const manufacturer = page.getByRole('region', { name: 'Manufacturer', exact: true });
  await expect(manufacturer.getByRole('listitem')).toHaveCount(5);
  await manufacturer.getByRole('button', { name: 'Show all 15 sources' }).click();
  await expect(manufacturer.getByRole('listitem')).toHaveCount(15);
  await manufacturer.getByRole('button', { name: 'Show fewer' }).click();
  await expect(manufacturer.getByRole('listitem')).toHaveCount(5);
});

test("a source's statement count opens the statements that cite it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  await page
    .getByRole('region', { name: 'Manufacturer', exact: true })
    .getByRole('button', { name: /^8 statements citing RS7 product page$/ })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { level: 2, name: /RS7 product page$/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('the page fits its height budgets: the default state at 1440 and at 390, and a traced part at 1440', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  await expect(page.getByRole('region', { name: 'Where the sources disagree' })).toBeVisible();
  expect(await pageHeight(page), 'default state at 1440 wide').toBeLessThanOrEqual(6500);

  await gotoItem(page, '#step=part-frame');
  await expect(dossierHeading(page)).toHaveText('Frame');
  expect(await pageHeight(page), 'a traced part at 1440 wide').toBeLessThanOrEqual(6500);

  await page.setViewportSize({ width: 390, height: 844 });
  await gotoItem(page, '#step=intro');
  await expect(page.getByRole('region', { name: 'Where the sources disagree' })).toBeVisible();
  expect(await pageHeight(page), 'default state at 390 wide').toBeLessThanOrEqual(12000);
});

test('the parts table becomes a stacked list below 720 px, with the same parts and evidence', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoItem(page, '#step=intro');
  const region = partsRegion(page);
  await expect(region.getByRole('table')).toBeHidden();
  const items = region.locator('ol > li');
  await expect(items.first()).toBeVisible();
  expect(await items.count()).toBe(16);
  await expect(items.first().getByRole('button', { name: /^All evidence/ })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
