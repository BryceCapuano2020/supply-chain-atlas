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

test('the stage fits a 1440 by 900 screen, its plate bottom inside the viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#step=intro');
  const plate = page.getByRole('region', { name: 'The stage' });
  await expect(plate).toBeVisible();

  const bottom = await plate.evaluate((element) => element.getBoundingClientRect().bottom);
  expect(bottom).toBeLessThanOrEqual(900);
});

test('the page stays within its height budget at 1440 and 390 wide', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#step=part-frame');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const desktop = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(desktop).toBeLessThan(6500);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const mobile = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(mobile).toBeLessThan(11000);
});

test('the mobile page does not scroll sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#step=part-frame');
  await expect(page.getByRole('region', { name: 'The stage' })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('the recording view hides the top bar, footer and sections below the stage', async ({
  page,
}) => {
  await page.goto('/?record=1');
  await expect(page.getByRole('region', { name: 'The stage' })).toBeVisible();

  await expect(page.getByRole('banner')).toHaveCount(0);
  await expect(page.getByRole('contentinfo')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Component index' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'How to read this atlas' })).toHaveCount(0);
});
