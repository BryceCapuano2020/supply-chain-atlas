import { expect, test, type Page } from '@playwright/test';

import { firstItemId, gotoItem, walkSteps } from './helpers';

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
    test.setTimeout(60_000);
    const id = await firstItemId(page);
    const steps = await walkSteps(page, id);
    const finding = steps.find((step) => step.id.startsWith('part-') && step.figure === 'globe');
    test.skip(finding === undefined, 'the study has no mapped component finding');
    await gotoItem(page, `#step=${finding?.id ?? 'intro'}`, id);
    const globe = page.locator('canvas').first();
    await expect(globe).toBeVisible();
    await page.waitForLoadState('networkidle');
    // Ten real animation frames, not a fixed time: a globe that turns would have moved by then.
    await waitForFrames(page, 10);
    let first = await globe.screenshot();
    // The detailed country layer can finish a finite crossfade after its request completes.
    // Wait for that paint to settle, then check that the camera stays still without input.
    await expect(async () => {
      await waitForFrames(page, 10);
      const previous = first;
      first = await globe.screenshot();
      expect(first.equals(previous)).toBe(true);
    }).toPass({ timeout: 5000 });
    await waitForFrames(page, 10);
    const second = await globe.screenshot();
    expect(second.equals(first)).toBe(true);
  });
});
