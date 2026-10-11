import { expect, test, type Page } from '@playwright/test';

import { bundleOf, firstItemId, firstPartHash, gotoItem, tracedParts } from './helpers';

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
  const parts = tracedParts(await bundleOf(page, await firstItemId(page)));
  test.skip(parts.length < 2, 'the item traces fewer than two parts');
  for (const part of parts.slice(0, 2)) {
    await partsRegion(page)
      .getByRole('button', { name: new RegExp(`^${part.label}`) })
      .first()
      .click();
    await expect(dossierHeading(page)).toHaveText(part.label);
    await expect(dossierHeading(page)).toBeInViewport();
  }
});

test('a value in the disagreements matrix opens the statement behind it in the drawer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  // The sections are lazy chunks: the page is quiet once they have all mounted, so the counts below see them.
  await page.waitForLoadState('networkidle');
  const matrix = page.getByRole('region', { name: 'Where the sources disagree' });
  const value = matrix.getByRole('button', { name: /^View evidence:/ }).first();
  test.skip((await value.count()) === 0, 'the study records no disagreement between its sources');
  await value.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { level: 2 })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('the sources list shows five per kind, and "Show all" reveals the rest', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  // The first kind with more than five sources: its "Show all" names how many there are.
  await page.waitForLoadState('networkidle');
  const showAll = page.getByRole('button', { name: /^Show all \d+ sources$/ }).first();
  test.skip((await showAll.count()) === 0, 'no kind of source has more than five entries');
  const total = Number((await showAll.textContent())?.match(/\d+/)?.[0] ?? 0);
  // Each kind of source is a section with its own list. The button's name changes when it is clicked, so the
  // section is marked once and found by that mark, not by the button.
  await showAll.evaluate((element) => {
    element.closest('section')?.setAttribute('data-e2e-group', 'under-test');
  });
  const group = page.locator('[data-e2e-group="under-test"]');
  await expect(group.getByRole('listitem')).toHaveCount(5);
  await group.getByRole('button', { name: /^Show all \d+ sources$/ }).click();
  await expect(group.getByRole('listitem')).toHaveCount(total);
  await group.getByRole('button', { name: 'Show fewer' }).click();
  await expect(group.getByRole('listitem')).toHaveCount(5);
});

test("a source's statement count opens the statements that cite it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  await page.waitForLoadState('networkidle');
  const count = page.getByRole('button', { name: /^\d+ statements citing / }).first();
  test.skip((await count.count()) === 0, 'no source has a statement citing it');
  await count.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { level: 2 })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('the page fits its height budgets: the default state at 1440 and at 390, and a traced part at 1440', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  await expect(page.getByRole('region', { name: 'Published listings differ' })).toBeVisible();
  expect(await pageHeight(page), 'default state at 1440 wide').toBeLessThanOrEqual(6500);

  const [first] = tracedParts(await bundleOf(page, await firstItemId(page)));
  await gotoItem(page, await firstPartHash(page));
  await expect(dossierHeading(page)).toHaveText(first?.label ?? '');
  expect(await pageHeight(page), 'a traced part at 1440 wide').toBeLessThanOrEqual(7000);

  await page.setViewportSize({ width: 390, height: 844 });
  await gotoItem(page, '#step=intro');
  await expect(page.getByRole('region', { name: 'Published listings differ' })).toBeVisible();
  expect(await pageHeight(page), 'default state at 390 wide').toBeLessThanOrEqual(12000);
});

test('the parts table becomes a stacked list below 720 px, with research coverage and evidence actions', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoItem(page, '#step=intro');
  const region = partsRegion(page);
  await expect(region.getByRole('table')).toBeHidden();
  const items = region.locator('ol > li');
  await expect(items.first()).toBeVisible();
  const parts = (await bundleOf(page, await firstItemId(page))).nodes.filter(
    (node) => node.kind === 'component',
  );
  expect(await items.count()).toBe(parts.length);
  await expect(items.first().getByText('Factory', { exact: true })).toBeVisible();
  await expect(items.first().getByText('Materials', { exact: true })).toBeVisible();
  await expect(items.first().getByRole('button', { name: /^View evidence for/ })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
