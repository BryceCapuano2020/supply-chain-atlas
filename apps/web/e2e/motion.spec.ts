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

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the journey does not start itself', async ({ page }) => {
    await gotoItem(page, '#step=intro');
    const counter = page
      .getByRole('region', { name: 'Current step' })
      .getByText(/^\d{2} \/ \d{2}$/);
    await expect(counter).toHaveText(/^01 \//);
    // A negative check: the journey's six-second interval must pass in real time with no movement.
    await page.waitForTimeout(6500);
    await expect(counter).toHaveText(/^01 \//);
    await expect(page.getByRole('button', { name: 'Play the journey' })).toBeVisible();
  });

  test('the globe does not turn: the same frame after ten animation frames', async ({ page }) => {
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
