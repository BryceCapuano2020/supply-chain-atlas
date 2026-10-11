import { expect, test, type Page } from '@playwright/test';

import { firstPartHash, gotoItem } from './helpers';

const COUNTER = /^\d{2} \/ \d{2}$/;

/** Presses Tab, or Shift+Tab, until the focused element's text is `label`. Keys only, no focus calls. */
async function tabTo(
  page: Page,
  label: string,
  options: { backwards?: boolean; limit?: number } = {},
) {
  const key = options.backwards ? 'Shift+Tab' : 'Tab';
  for (let press = 0; press < (options.limit ?? 40); press += 1) {
    const text = await page.evaluate(() => document.activeElement?.textContent.trim() ?? '');
    if (text === label) {
      return;
    }
    await page.keyboard.press(key);
  }
  throw new Error(`could not reach "${label}" with ${key}`);
}

test('a keyboard-only reader can skip to the journey, step, play, open evidence, close it and come back', async ({
  page,
}) => {
  await gotoItem(page, await firstPartHash(page));
  const counter = page.getByRole('region', { name: 'Current step' }).getByText(COUNTER);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // The stepper mounts with the stage: the count is read once its first step is on the page.
  await expect(page.locator('ol[aria-label="Steps"] ol button').first()).toBeAttached();
  const total = String(await page.locator('ol[aria-label="Steps"] ol button').count()).padStart(
    2,
    '0',
  );

  // The skip link is the first stop, and it lands on the controls.
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to the journey controls' });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#journey-controls')).toBeFocused();

  // Arrow keys step through the journey from the controls.
  await expect(counter).toHaveText(`03 / ${total}`);
  await page.keyboard.press('ArrowRight');
  await expect(counter).toHaveText(`04 / ${total}`);
  await page.keyboard.press('ArrowLeft');
  await expect(counter).toHaveText(`03 / ${total}`);

  // Play with the keyboard, then pause with Space on the same button.
  await tabTo(page, 'Play');
  await page.keyboard.press('Enter');
  const pause = page.getByRole('button', { name: 'Pause' });
  await expect(pause).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Play' })).toBeFocused();

  // Open the evidence from the caption, then close it with Escape.
  await tabTo(page, 'See the evidence');
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { level: 2 })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'See the evidence' })).toBeFocused();
});
