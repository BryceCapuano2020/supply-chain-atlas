import { expect, test } from '@playwright/test';

test('loads the atlas shell', async ({ page, request }) => {
  await page.goto('/');

  await expect(page.getByRole('banner').getByText('Supply Chain Atlas')).toBeVisible();

  const indexResponse = await request.get('/products/index.json');
  if (indexResponse.ok()) {
    const entries = (await indexResponse.json()) as { title: string }[];
    const first = entries[0];
    if (first) {
      await expect(page.getByRole('heading', { level: 1, name: first.title })).toBeVisible();
    }
  }
});
