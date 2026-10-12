import { expect, test, type Page } from '@playwright/test';

import { bundleOf, firstItemId, firstPartHash, gotoItem, tracedParts } from './helpers';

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

test('a keyboard-only reader can navigate findings, open evidence, close it and return', async ({
  page,
}) => {
  const id = await firstItemId(page);
  await gotoItem(page, await firstPartHash(page));
  const firstPart = tracedParts(await bundleOf(page, id))[0];
  if (firstPart === undefined) test.skip(true, 'the study traces no part');
  const questionGroup = page.getByRole('group', {
    name: `${firstPart?.label ?? ''} questions`,
  });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(questionGroup.getByRole('button', { name: 'Maker & factory' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // The skip link is the first stop, and it lands on the controls.
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to the journey controls' });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#journey-controls')).toBeFocused();

  // Arrow keys move between the selected part's two reader questions.
  await page.keyboard.press('ArrowRight');
  await expect(questionGroup.getByRole('button', { name: 'Materials' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('region', { name: 'Current finding' })).toBeInViewport({
    ratio: 0.2,
  });
  await page.keyboard.press('ArrowLeft');
  await expect(questionGroup.getByRole('button', { name: 'Maker & factory' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('region', { name: 'Current finding' })).toBeInViewport({
    ratio: 0.2,
  });
  await expect(page.getByRole('button', { name: 'Play' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pause' })).toHaveCount(0);

  // Open the evidence from the caption, then close it with Escape.
  await tabTo(page, 'View evidence');
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { level: 2 })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'View evidence', exact: true })).toBeFocused();
});
