import { expect, test } from '@playwright/test';

import { gotoItem } from './helpers';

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
