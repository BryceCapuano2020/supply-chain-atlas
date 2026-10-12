import { expect, test, type Page } from '@playwright/test';

import { filterParts, partRows, sortParts } from '../src/app/sections/parts';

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

async function openSectionDisclosure(page: Page, id: string): Promise<void> {
  const details = page.locator(`#${id} details[data-section-disclosure]`);
  await expect(details).toBeAttached();
  if (!(await details.evaluate((element) => (element as HTMLDetailsElement).open))) {
    await details.locator('summary').click();
  }
  await expect(details).toHaveAttribute('open', '');
}

function normalizedPartName(name: string): string {
  return name.replace(/\s+in depth\s*$/i, '').trim();
}

test('the Refine control sorts parts by name and marks the selected order', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  const table = partsRegion(page).getByRole('table');
  await partsRegion(page).getByText('Refine', { exact: true }).click();
  const sort = partsRegion(page).getByLabel('Sort by');
  await sort.selectOption('label-ascending');
  await expect(sort).toHaveValue('label-ascending');

  const names = (await table.locator('tbody tr th[scope="row"] button').allTextContents()).map(
    (name) => name.replace(/\s+in depth\s*$/i, '').trim(),
  );
  expect(names.length).toBeGreaterThan(1);
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));

  await sort.selectOption('label-descending');
  const descendingNames = (
    await table.locator('tbody tr th[scope="row"] button').allTextContents()
  ).map((name) => name.replace(/\s+in depth\s*$/i, '').trim());
  expect(descendingNames).toEqual([...names].reverse());
});

test('the open-questions column sorts most first, and the count is read as a number', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  const table = partsRegion(page).getByRole('table');
  await partsRegion(page).getByText('Refine', { exact: true }).click();
  const sort = partsRegion(page).getByLabel('Sort by');
  await sort.selectOption('open-descending');
  await expect(sort).toHaveValue('open-descending');
  const bundle = await bundleOf(page, await firstItemId(page));
  const expected = sortParts(partRows(bundle), { key: 'open', direction: 'descending' }).map(
    (row) => row.label,
  );
  const actual = (await table.locator('tbody tr th[scope="row"] button').allTextContents()).map(
    (name) => name.replace(/\s+in depth\s*$/i, '').trim(),
  );
  expect(actual).toEqual(expected);
});

test('Refine filters the part index, and search narrows those filtered results', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  const bundle = await bundleOf(page, await firstItemId(page));
  const rows = partRows(bundle);
  const region = partsRegion(page);
  await region.locator('summary').filter({ hasText: 'Refine' }).click();

  const examined = region.getByRole('button', { name: 'Examined in depth', exact: true });
  await examined.click();
  await expect(examined).toHaveAttribute('aria-pressed', 'true');
  const expected = filterParts(rows, '', 'examined').map((row) => row.label);
  const actualNames = async () =>
    (
      await region.getByRole('table').locator('tbody tr th[scope="row"] button').allTextContents()
    ).map(normalizedPartName);
  await expect.poll(actualNames).toEqual(expected);

  const query = expected[0]?.split(/\s+/)[0];
  if (query === undefined) throw new Error('the study has an examined part');
  await region.getByRole('searchbox', { name: 'Search parts' }).fill(query);
  const searched = filterParts(rows, query, 'examined').map((row) => row.label);
  await expect.poll(actualNames).toEqual(searched);
  await expect(region.getByRole('status')).toHaveText(`${searched.length} of ${rows.length} parts`);
});

test('choosing a part in the table opens its dossier and brings it into view', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  const parts = tracedParts(await bundleOf(page, await firstItemId(page)));
  test.skip(parts.length < 2, 'the item traces fewer than two parts');
  for (const [index, part] of parts.slice(0, 2).entries()) {
    await partsRegion(page)
      .getByRole('button', { name: new RegExp(`^${part.label}`) })
      .first()
      .click();
    await expect(dossierHeading(page)).toHaveText(part.label);
    await expect(dossierHeading(page)).toBeInViewport();
    if (index === 0) {
      const details = page.locator('#dossier details');
      await expect(details.first()).toBeAttached();
      for (let group = 0; group < (await details.count()); group += 1) {
        await expect(details.nth(group)).not.toHaveAttribute('open', '');
      }
      await details.first().locator('summary').click();
      await expect(details.first()).toHaveAttribute('open', '');
      await details.first().locator('summary').click();
      await expect(details.first()).not.toHaveAttribute('open', '');
    }
  }
});

test('a value in the disagreements matrix opens the statement behind it in the drawer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  // The sections are lazy chunks: the page is quiet once they have all mounted, so the counts below see them.
  await page.waitForLoadState('networkidle');
  const differences = page.locator('#disagreements');
  await openSectionDisclosure(page, 'disagreements');
  const matrix = differences;
  const value = matrix.getByRole('button', { name: /^View evidence:/ }).first();
  test.skip((await value.count()) === 0, 'the study records no disagreement between its sources');
  await value.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { level: 2 })).toBeVisible();
  await expect(dialog.getByRole('article')).toHaveCount(1);

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('the sources list shows five per kind, and "Show all" reveals the rest', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  // The first kind with more than five sources: its "Show all" names how many there are.
  await page.waitForLoadState('networkidle');
  await openSectionDisclosure(page, 'sources');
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
  await openSectionDisclosure(page, 'sources');
  const count = page.getByRole('button', { name: /^\d+ statements citing / }).first();
  test.skip((await count.count()) === 0, 'no source has a statement citing it');
  const expectedStatements = Number(
    (await count.getAttribute('aria-label'))?.match(/^\d+/)?.[0] ?? 0,
  );
  await count.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { level: 2 })).toBeVisible();
  await expect(dialog.getByRole('article')).toHaveCount(expectedStatements);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('secondary sections start closed, and global questions live inside Research method and data', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  await page.waitForLoadState('networkidle');
  for (const id of ['disagreements', 'sources', 'method']) {
    const details = page.locator(`#${id} details[data-section-disclosure]`);
    await expect(details).toBeAttached();
    await expect(details).not.toHaveAttribute('open', '');
  }
  await openSectionDisclosure(page, 'method');
  await expect(page.locator('#method')).toContainText('Open questions: all parts');
});

test('the page fits its height budgets: the default state at 1440 and at 390, and a traced part at 1440', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  await openSectionDisclosure(page, 'disagreements');
  expect(await pageHeight(page), 'default state at 1440 wide').toBeLessThanOrEqual(6500);

  const [first] = tracedParts(await bundleOf(page, await firstItemId(page)));
  await gotoItem(page, await firstPartHash(page));
  await expect(dossierHeading(page)).toHaveText(first?.label ?? '');
  expect(await pageHeight(page), 'a traced part at 1440 wide').toBeLessThanOrEqual(7000);

  await page.setViewportSize({ width: 390, height: 844 });
  await gotoItem(page, '#step=intro');
  await openSectionDisclosure(page, 'disagreements');
  expect(await pageHeight(page), 'default state at 390 wide').toBeLessThanOrEqual(12000);
});

test('the parts index becomes a stacked list below 720 px, with listed values and selection actions', async ({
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
  const rows = partRows(await bundleOf(page, await firstItemId(page)));
  const headers = page.locator('#parts table thead th');
  await expect(headers).toHaveText(['No.', 'Part', 'Listed as']);
  await expect(items.first().getByRole('button')).toBeVisible();
  const firstRow = rows[0];
  if (firstRow === undefined) throw new Error('the study has at least one listed part');
  await expect(items.first()).toContainText(firstRow.listedAs ?? 'No listed model');
  await items.first().getByRole('button').click();
  await expect(dossierHeading(page)).toHaveText(firstRow.label);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
