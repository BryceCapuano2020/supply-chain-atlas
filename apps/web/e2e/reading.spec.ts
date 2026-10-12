import { expect, test, type Page } from '@playwright/test';

import {
  bundleOf,
  currentStepId,
  firstItemId,
  nextReaderButton,
  tracedParts,
  walkSteps,
} from './helpers';
import { serveFixtureItems } from './items';

async function openSection(page: Page, label: string): Promise<void> {
  const contents = page.getByText('Contents', { exact: true });
  if (!(await page.getByRole('navigation', { name: 'Study sections' }).isVisible())) {
    await contents.click();
  }
  await page
    .getByRole('navigation', { name: 'Study sections' })
    .getByRole('link', { name: label, exact: true })
    .click();
}

test('opening evidence keeps the selected reader finding stable, without playback controls', async ({
  page,
}) => {
  const id = await firstItemId(page);
  await page.goto(`items/${id}/#step=intro`);
  const stage = page.getByRole('region', { name: 'The stage' });
  const evidence = stage.getByRole('button', { name: 'View evidence' });
  await expect(evidence).toHaveCount(0);

  for (let attempt = 0; attempt < 100 && (await evidence.count()) === 0; attempt += 1) {
    const next = nextReaderButton(page);
    if (!(await next.isEnabled())) break;
    await next.click();
  }
  await expect(evidence).toBeEnabled();
  const heldStep = await currentStepId(page);
  await evidence.click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(4000);
  await expect.poll(() => currentStepId(page)).toBe(heldStep);
  await expect(page.getByRole('button', { name: 'Play' })).toHaveCount(0);
});

test('the reader can move between a part’s two questions and back to its materials finding', async ({
  page,
}) => {
  await serveFixtureItems(page);
  await page.goto('items/test-bike/#step=explode');
  const navigation = page.getByRole('group', { name: 'Study navigation' });
  await expect(page).toHaveURL(/#step=explode$/);
  await expect(navigation.getByRole('button', { name: 'Previous finding' })).toBeDisabled();

  const [first, second] = tracedParts(await bundleOf(page, 'test-bike'));
  test.skip(first === undefined || second === undefined, 'the fixture needs two traced parts');
  const firstNext = navigation.getByRole('button', { name: `Next: ${first?.label ?? ''}` });
  await firstNext.click();
  await expect(page).toHaveURL(new RegExp(`#step=part-${first?.nodeId ?? ''}$`));
  const questions = page.getByRole('group', { name: `${first?.label ?? ''} questions` });
  const materials = questions.getByRole('button', { name: 'Materials' });
  test.skip((await materials.count()) === 0, 'the first part has no materials question');
  await materials.click();
  await expect(page).toHaveURL(new RegExp(`#step=materials-${first?.nodeId ?? ''}$`));
  await expect(page.getByRole('region', { name: 'Current finding' })).toBeInViewport({
    ratio: 0.2,
  });
  await expect(
    navigation.getByRole('button', { name: `Next: ${second?.label ?? ''}` }),
  ).toBeEnabled();
  await navigation.getByRole('button', { name: `Next: ${second?.label ?? ''}` }).click();
  await expect(page).toHaveURL(new RegExp(`#step=part-${second?.nodeId ?? ''}$`));
  const previous = navigation.getByRole('button', {
    name: `Previous: Materials for ${first?.label ?? ''}`,
  });
  await expect(previous).toBeEnabled();
  await previous.click();
  await expect(page).toHaveURL(new RegExp(`#step=materials-${first?.nodeId ?? ''}$`));
  await expect(page.getByRole('region', { name: 'Current finding' })).toBeInViewport({
    ratio: 0.2,
  });
});

test('Sources and Research method start quiet and open when chosen from navigation', async ({
  page,
}) => {
  await serveFixtureItems(page);
  await page.goto('items/test-bike/');
  const sources = page.locator('#sources details');
  const method = page.locator('#method details');
  await expect(sources).toBeAttached();
  await expect(method).toBeAttached();
  await expect(sources).not.toHaveAttribute('open', '');
  await expect(method).not.toHaveAttribute('open', '');

  await openSection(page, 'Sources');
  await expect(sources).toHaveAttribute('open', '');
  await expect(sources).toContainText('Sources are grouped by role.');

  await page.getByRole('banner').getByRole('link', { name: 'Method', exact: true }).click();
  await expect(method).toHaveAttribute('open', '');
  await expect(method).toContainText(
    'Each statement records its source, exact quote and date checked.',
  );
});

test('an untraced part selection survives reload and browser Back/Forward', async ({ page }) => {
  await serveFixtureItems(page);
  await page.goto('items/test-kettle/#parts');
  const parts = page.getByRole('region', { name: 'Parts', exact: true });
  await expect(parts).toBeVisible();
  const lid = parts.getByRole('button', { name: 'Lid', exact: true });
  const cord = parts.getByRole('button', { name: 'Cord', exact: true });

  await lid.click();
  await expect(page).toHaveURL(/\?part=lid(?:#|$)/);
  await expect(lid).toHaveAttribute('aria-current', 'true');
  const returnToParts = page.getByRole('button', { name: 'Back to parts' });
  await expect(returnToParts).toBeVisible();
  await returnToParts.click();
  await expect(parts.getByRole('heading', { name: 'Parts', exact: true })).toBeFocused();
  await page.reload();
  await expect(parts.getByRole('button', { name: 'Lid', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  );

  await cord.click();
  await expect(page).toHaveURL(/\?part=cord(?:#|$)/);
  await expect(cord).toHaveAttribute('aria-current', 'true');
  await page.goBack();
  await expect(parts.getByRole('button', { name: 'Lid', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await page.goForward();
  await expect(parts.getByRole('button', { name: 'Cord', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  );
});

test('a part selected from build differences returns focus to that section', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`items/${await firstItemId(page)}/#disagreements`);
  const differences = page.locator('#disagreements');
  await expect(differences).toBeVisible();
  const part = differences.locator('table tbody tr th button').first();
  test.skip((await part.count()) === 0, 'the study has no published build differences');

  await part.click();
  const returnButton = page.getByRole('button', { name: 'Back to build differences' });
  await expect(returnButton).toBeVisible();
  await returnButton.click();
  await expect(differences.getByRole('heading', { name: 'Build differences' })).toBeFocused();
});

test('a vertical touch gesture on the map scrolls the page', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const id = await firstItemId(page);
  const steps = await walkSteps(page, id);
  const globe = steps.find((step) => step.figure === 'globe');
  test.skip(globe === undefined, 'the study has no globe figure');
  await page.goto(`items/${id}/#step=${globe?.id ?? 'intro'}`);
  const canvas = page.locator('[data-figure="globe"] canvas').first();
  await expect(canvas).toBeVisible();
  await expect(page.locator('#dossier')).toBeAttached();
  const box = await canvas.boundingBox();
  if (box === null) throw new Error('the globe canvas has a visible touch target');

  const startY = Math.max(120, Math.min(box.y + box.height / 2, 700));
  const x = Math.round(box.x + box.width / 2);
  const touchAction = await canvas.evaluate((element) => {
    const stage = element.parentElement;
    if (stage === null) throw new Error('the canvas belongs to the globe touch surface');
    return getComputedStyle(stage).touchAction;
  });
  expect(touchAction).toContain('pan-y');
  const before = await page.evaluate(() => window.scrollY);
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y: startY }],
  });
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x, y: startY - 180 }],
  });
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect
    .poll(() => page.evaluate(() => window.scrollY), { timeout: 3000 })
    .toBeGreaterThan(before + 10);
  await session.detach();
});

test('returning to filtered parts follows the section after the dossier changes height', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`items/${await firstItemId(page)}/#step=part-frame`);
  const parts = page.locator('#parts');
  await openSection(page, 'Parts');
  await parts.getByRole('searchbox').fill('Fork');
  const fork = parts.getByRole('button', { name: 'Fork', exact: true });
  await expect(fork).toBeInViewport();
  const before = await parts.evaluate((element) => element.getBoundingClientRect().top);
  await fork.click();
  await expect(
    page.locator('#dossier').getByRole('heading', { name: 'Fork', exact: true }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Back to parts', exact: true }).click();
  await expect(parts.getByRole('searchbox')).toHaveValue('Fork');
  await expect(fork).toBeInViewport();
  await expect
    .poll(async () =>
      Math.abs((await parts.evaluate((element) => element.getBoundingClientRect().top)) - before),
    )
    .toBeLessThan(3);
});
