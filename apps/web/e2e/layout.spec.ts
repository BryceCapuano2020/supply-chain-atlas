import { expect, test } from '@playwright/test';

import { firstItemId, walkSteps } from './helpers';

const PHONE_WIDTHS = [320, 390, 768, 899] as const;
const CAPTION_VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
] as const;

async function openAtStep(page: Parameters<typeof firstItemId>[0], hash: string): Promise<void> {
  const id = await firstItemId(page);
  await page.goto(`items/${id}/${hash}`);
  await expect(page.locator('section[aria-label="The stage"]')).toBeVisible();
  await expect(page.locator('figure[data-figure]').first()).toBeVisible();
  await expect(page.locator('#dossier')).toBeAttached();
}

test('flowing material and unknown figures have height and end before the dossier on phones', async ({
  page,
}) => {
  const id = await firstItemId(page);
  await page.goto(`items/${id}/#step=intro`);
  const steps = await walkSteps(page, id);
  const targets = steps.filter((step) => step.figure === 'chain' || step.figure === 'unknown');
  test.skip(targets.length === 0, 'the study has no material or unknown figures');

  for (const width of PHONE_WIDTHS) {
    await page.setViewportSize({ width, height: 844 });
    for (const target of targets) {
      await openAtStep(page, `#step=${target.id}`);
      if (target.figure === 'chain') {
        await expect(page.locator('[data-mode="chain"] [role="group"]').first()).toBeVisible();
      }
      const geometry = await page.evaluate(() => {
        const figure = document.querySelector<HTMLElement>('figure[data-figure]');
        const box = figure?.querySelector<HTMLElement>('[data-mode]');
        const dossier = document.querySelector<HTMLElement>('#dossier');
        if (!figure || !box || !dossier) {
          throw new Error('figure, figure box and dossier are present');
        }
        const figureRect = figure.getBoundingClientRect();
        const boxRect = box.getBoundingClientRect();
        return {
          mode: figure.dataset.figure,
          figureHeight: figureRect.height,
          boxHeight: boxRect.height,
          figureBottom: figureRect.bottom,
          dossierTop: dossier.getBoundingClientRect().top,
          viewportWidth: window.innerWidth,
        };
      });
      expect(geometry.figureHeight, `${width}px ${geometry.mode} figure`).toBeGreaterThan(40);
      expect(geometry.boxHeight, `${width}px ${geometry.mode} box`).toBeGreaterThan(0);
      expect(
        geometry.figureBottom,
        `${width}px ${geometry.mode} figure must finish before dossier`,
      ).toBeLessThanOrEqual(geometry.dossierTop + 1);
      expect(geometry.viewportWidth).toBe(width);
    }
  }
});

test('caption copy stays inside its content-sized band at desktop viewports', async ({ page }) => {
  test.setTimeout(120_000);
  const id = await firstItemId(page);
  await page.goto(`items/${id}/#step=intro`);
  const steps = await walkSteps(page, id);

  for (const viewport of CAPTION_VIEWPORTS) {
    await page.setViewportSize(viewport);
    for (const step of steps) {
      await page.goto(`items/${id}/#step=${step.id}`);
      const band = page.getByRole('region', { name: 'Current step' });
      await expect(band).toBeVisible();
      const fit = await band.evaluate((element) => {
        const bandRect = element.getBoundingClientRect();
        const content = [...element.children].map((child) => child.getBoundingClientRect());
        const serifSizes = [...element.querySelectorAll<HTMLElement>('p')]
          .filter((paragraph) => getComputedStyle(paragraph).fontFamily.includes('Newsreader'))
          .map((paragraph) => Number.parseFloat(getComputedStyle(paragraph).fontSize));
        return {
          scrollHeight: element.scrollHeight,
          clientHeight: element.clientHeight,
          scrollWidth: element.scrollWidth,
          clientWidth: element.clientWidth,
          contentBottom: Math.max(...content.map((rect) => rect.bottom)),
          bandBottom: bandRect.bottom,
          importantTextSizes: serifSizes,
        };
      });
      expect(
        fit.scrollHeight,
        `${viewport.width}x${viewport.height} ${step.id}`,
      ).toBeLessThanOrEqual(fit.clientHeight + 1);
      expect(fit.scrollWidth).toBeLessThanOrEqual(fit.clientWidth + 1);
      expect(fit.contentBottom).toBeLessThanOrEqual(fit.bandBottom + 1);
      expect(fit.importantTextSizes.length).toBeGreaterThan(0);
      expect(fit.importantTextSizes.every((size) => size >= 20)).toBe(true);
    }
  }
});

test('caption band grows around enlarged text instead of clipping it', async ({ page }) => {
  const id = await firstItemId(page);
  await page.goto(`items/${id}/#step=intro`);
  const band = page.getByRole('region', { name: 'Current step' });
  await expect(band).toBeVisible();
  const before = await band.evaluate((element) => element.getBoundingClientRect().height);

  // Emulate a reader enlarging the caption text in browser preferences.
  await page.addStyleTag({
    content:
      '[aria-label="Current step"] p { font-size: 2em !important; line-height: 1.25 !important; }',
  });
  const fit = await band.evaluate((element) => {
    const bandRect = element.getBoundingClientRect();
    const paragraphs = [...element.querySelectorAll<HTMLElement>('p')];
    const firstParagraph = paragraphs[0];
    if (firstParagraph === undefined) {
      throw new Error('the current step has caption text');
    }
    const contentBottom = Math.max(
      ...paragraphs.map((paragraph) => paragraph.getBoundingClientRect().bottom),
    );
    const requiredTextSize = Number.parseFloat(getComputedStyle(firstParagraph).fontSize);
    return {
      height: bandRect.height,
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
      contentBottom,
      bandBottom: bandRect.bottom,
      requiredTextSize,
    };
  });

  expect(fit.requiredTextSize).toBeGreaterThan(30);
  expect(fit.height).toBeGreaterThan(before);
  expect(fit.scrollHeight).toBeLessThanOrEqual(fit.clientHeight + 1);
  expect(fit.contentBottom).toBeLessThanOrEqual(fit.bandBottom + 1);
});

test('expanded unknown questions keep the opening text and collapse control reachable', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const id = await firstItemId(page);
  await page.goto(`items/${id}/#step=intro`);
  const steps = await walkSteps(page, id);
  const targets = steps.filter((step) => step.figure === 'unknown');
  test.skip(targets.length === 0, 'the study has no unknown plate');
  let expandedQuestions = false;

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    for (const target of targets) {
      await openAtStep(page, `#step=${target.id}`);
      const unknown = page.locator('[data-mode="unknown"]');
      const showAll = unknown.getByRole('button', { name: /^Show all \d+ open questions$/ });
      if ((await showAll.count()) === 0) {
        continue;
      }
      expandedQuestions = true;
      await expect(unknown.locator('p').first()).toBeVisible();
      await showAll.click();
      const firstQuestion = unknown.getByRole('list').locator('li').first();
      await expect(firstQuestion).toBeVisible();
      const showFewer = unknown.getByRole('button', { name: 'Show fewer' });
      await expect(showFewer).toBeVisible();
      const overflow = await showFewer.evaluate((element) => {
        const questions = element.parentElement;
        const plate = questions?.parentElement;
        return plate === null || plate === undefined ? '' : getComputedStyle(plate).overflowY;
      });
      expect(overflow).toBe('visible');
      await showFewer.click();
      await expect(showAll).toBeVisible();
    }
  }
  expect(expandedQuestions, 'at least one unknown step has expandable questions').toBe(true);
});

test('phone navigation exposes part choice, Maker and Materials, and 44px transport targets', async ({
  page,
}) => {
  const id = await firstItemId(page);
  await page.goto(`items/${id}/#step=intro`);
  const steps = await walkSteps(page, id);
  const target = steps.find(
    (step) =>
      step.id.startsWith('part-') &&
      steps.some((candidate) => candidate.id === `materials-${step.id.slice('part-'.length)}`),
  );
  test.skip(target === undefined, 'the study has no part with both Maker and Materials beats');

  await page.setViewportSize({ width: 390, height: 844 });
  await openAtStep(page, '#step=intro');
  const partPicker = page.getByRole('combobox', { name: 'Choose a part' });
  await partPicker.selectOption(target?.id ?? '');
  await expect(partPicker).toHaveValue(target?.id ?? '');

  const selectedPart = (await partPicker.locator('option:checked').textContent())?.trim();
  const view = page.getByRole('group', { name: `${selectedPart}: view` });
  const maker = view.getByRole('button', { name: 'Maker' });
  const materials = view.getByRole('button', { name: 'Materials' });
  await expect(maker).toBeVisible();
  await expect(materials).toBeVisible();
  const targets = await page
    .locator('#journey-controls button')
    .evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().height));
  expect(targets.length).toBeGreaterThan(0);
  expect(targets.every((height) => height >= 44)).toBe(true);
  expect(
    await partPicker.evaluate((element) => element.getBoundingClientRect().height),
  ).toBeGreaterThanOrEqual(44);

  await materials.click();
  await expect(page).toHaveURL(new RegExp(`#step=materials-${target?.id.slice('part-'.length)}$`));
});
