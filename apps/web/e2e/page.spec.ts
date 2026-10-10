import { expect, test } from '@playwright/test';

const COUNTER = /^\d{2} \/ \d{2}$/;

test('the product page loads with no alert and logs no console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'The stage' })).toBeVisible();

  await page.getByRole('button', { name: 'Next step' }).click();
  await expect(page.getByRole('region', { name: 'The stage' }).getByText(COUNTER)).toBeVisible();

  expect(errors).toEqual([]);
});

test('Next advances the caption to the following step', async ({ page }) => {
  await page.goto('/#step=intro');
  const stage = page.getByRole('region', { name: 'The stage' });
  const counter = stage.getByText(COUNTER);
  const first = await counter.textContent();

  await page.getByRole('button', { name: 'Next step' }).click();

  await expect(counter).not.toHaveText(first ?? '');
  await expect(page).toHaveURL(/#step=/);
});

test('the evidence drawer opens from the caption and closes with Escape', async ({ page }) => {
  await page.goto('/#step=intro');
  const stage = page.getByRole('region', { name: 'The stage' });
  const evidence = stage.getByRole('button', { name: 'See the evidence' });

  // The intro has no claims; step forward until the caption offers evidence.
  for (let attempt = 0; attempt < 6 && !(await evidence.isEnabled()); attempt += 1) {
    await page.getByRole('button', { name: 'Next step' }).click();
  }
  await expect(evidence).toBeEnabled();

  await evidence.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});
