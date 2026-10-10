import { expect, test } from '@playwright/test';

test('loads the real product without the error state', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('banner').getByText('Supply Chain Atlas')).toBeVisible();

  const entries = await page.evaluate(async () => {
    const response = await fetch(new URL('products/index.json', document.baseURI));
    if (!response.ok) {
      throw new Error(`products/index.json returned ${response.status}`);
    }
    return (await response.json()) as { title: string }[];
  });
  const [first] = entries;
  if (!first) {
    throw new Error('products/index.json lists no products');
  }

  await expect(page.getByRole('heading', { level: 1, name: first.title })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
