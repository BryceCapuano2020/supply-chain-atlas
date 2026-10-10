import { expect, test } from '@playwright/test';

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the journey does not start itself', async ({ page }) => {
    await page.goto('/#step=intro');
    const counter = page
      .getByRole('region', { name: 'Current step' })
      .getByText(/^\d{2} \/ \d{2}$/);
    await expect(counter).toHaveText(/^01 \//);
    await page.waitForTimeout(6500);
    await expect(counter).toHaveText(/^01 \//);
    await expect(page.getByRole('button', { name: 'Play the journey' })).toBeVisible();
  });

  test('the globe does not turn: two frames a second apart are identical', async ({ page }) => {
    await page.goto('/#step=intro');
    const globe = page.locator('canvas').first();
    await expect(globe).toBeVisible();
    const first = await globe.screenshot();
    await page.waitForTimeout(1500);
    const second = await globe.screenshot();
    expect(second.equals(first)).toBe(true);
  });
});
