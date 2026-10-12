import { expect, test, type Page } from '@playwright/test';

import { gotoItem } from './helpers';

/** Resolves once the page has painted `count` animation frames. Condition-based, not a timed sleep. */
function waitForFrames(page: Page, count: number): Promise<void> {
  return page.evaluate(
    (frames) =>
      new Promise<void>((resolve) => {
        let seen = 0;
        const tick = (): void => {
          seen += 1;
          if (seen >= frames) {
            resolve();
            return;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    count,
  );
}

test.describe('manual pacing and still figures', () => {
  test('reader findings do not advance automatically', async ({ page }) => {
    await gotoItem(page, '#step=intro');
    // A negative check: wait past the former autoplay interval and verify the legacy hash is unchanged.
    await page.waitForTimeout(6500);
    await expect(page).toHaveURL(/#step=intro$/);
    await expect(page.getByRole('button', { name: 'Play' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Pause' })).toHaveCount(0);
  });

  test('the globe remains still by default across ten animation frames', async ({ page }) => {
    // Software WebGL paints a few frames a second, so this test has its own limit.
    test.setTimeout(60_000);
    await gotoItem(page, '#step=intro');
    const globe = page.locator('canvas').first();
    await expect(globe).toBeVisible();
    // Ten real animation frames, not a fixed time: a globe that turns would have moved by then.
    await waitForFrames(page, 10);
    const first = await globe.screenshot();
    await waitForFrames(page, 10);
    const second = await globe.screenshot();
    expect(second.equals(first)).toBe(true);
  });
});
