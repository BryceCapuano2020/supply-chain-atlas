import { expect, test } from '@playwright/test';

import { firstItemId, gotoItem } from './helpers';

// This project runs against a build made with SCV_BASE=/atlas-test/, so every URL the page needs
// must resolve under that path.
test('the product loads under a sub-path and no asset request fails', async ({ page }) => {
  const failed: string[] = [];
  page.on('response', (response) => {
    if (response.status() >= 400) {
      failed.push(`${response.status()} ${response.url()}`);
    }
  });

  await gotoItem(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(new URL(page.url()).pathname.startsWith('/atlas-test/')).toBe(true);

  const index = await page.request.get('products/index.json');
  expect(index.ok()).toBe(true);
  expect(failed).toEqual([]);
});

// The legacy address is moved by a script in the head. Under a sub-path that script must be named by the base
// path, or the page would ask the site root for it and the old address would never move.
test('an old ?product= address moves to the study under the sub-path, through a script on the base path', async ({
  page,
}) => {
  const id = await firstItemId(page);
  const home = await (await page.request.get('./')).text();
  expect(home).toMatch(/<script defer src="\/atlas-test\/legacy-route\.js"><\/script>/);

  await page.goto(`./?product=${id}#step=intro`);
  await expect(page).toHaveURL(new RegExp(`/atlas-test/items/${id}/#step=intro$`));
  await expect(page.getByRole('alert')).toHaveCount(0);
});
