import { expect, test } from '@playwright/test';

import { firstItemId, unknownStatementForStep, walkSteps } from './helpers';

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
        const figure = page.locator('figure[data-figure="chain"]');
        const focusedMaterials = figure.getByRole('group', {
          name: /^Product-linked materials for /,
        });
        if ((await focusedMaterials.count()) > 0) {
          await expect(focusedMaterials).toBeVisible();
        } else {
          await expect(figure).toContainText(
            'No material specification is recorded for this build.',
          );
        }
      }
      const geometry = await page.evaluate(() => {
        const figure = document.querySelector<HTMLElement>('figure[data-figure]');
        const box = figure?.querySelector<HTMLElement>('[data-mode="chain"]');
        const dossier = document.querySelector<HTMLElement>('#dossier');
        if (!figure || !dossier) {
          throw new Error('figure and dossier are present');
        }
        const figureRect = figure.getBoundingClientRect();
        const boxRect = box?.getBoundingClientRect();
        return {
          mode: figure.dataset.figure,
          figureHeight: figureRect.height,
          boxHeight: boxRect?.height ?? 0,
          figureBottom: figureRect.bottom,
          dossierTop: dossier.getBoundingClientRect().top,
          viewportWidth: window.innerWidth,
        };
      });
      expect(geometry.figureHeight, `${width}px ${geometry.mode} figure`).toBeGreaterThan(40);
      if (geometry.mode === 'chain') {
        if (geometry.boxHeight > 0) {
          expect(geometry.boxHeight, `${width}px chain box`).toBeGreaterThan(0);
        }
      }
      expect(
        geometry.figureBottom,
        `${width}px ${geometry.mode} figure must finish before dossier`,
      ).toBeLessThanOrEqual(geometry.dossierTop + 1);
      expect(geometry.viewportWidth).toBe(width);
    }
  }
});

test('expanded general manufacturing context stays below the finding and above the dossier', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const id = await firstItemId(page);
  const steps = await walkSteps(page, id);
  const chain = steps.find((step) => step.figure === 'chain');
  test.skip(chain === undefined, 'the study has no material figure');
  await openAtStep(page, `#step=${chain?.id ?? ''}`);
  const figure = page.locator('figure[data-figure="chain"]');
  const disclosure = figure.locator('details').last();
  await disclosure.locator('summary').click();
  await expect(disclosure).toHaveAttribute('open', '');
  await expect(disclosure.locator('[role="group"]')).toBeVisible();
  const geometry = await page.evaluate(() => {
    const finding = document.querySelector<HTMLElement>('[aria-label="Current finding"]');
    const figure = document.querySelector<HTMLElement>('figure[data-figure="chain"]');
    const dossier = document.querySelector<HTMLElement>('#dossier');
    const disclosures = figure?.querySelectorAll<HTMLElement>('details');
    const details = disclosures?.[disclosures.length - 1];
    if (!finding || !figure || !dossier || !details) throw new Error('reader layout is present');
    return {
      findingBottom: finding.getBoundingClientRect().bottom,
      figureTop: figure.getBoundingClientRect().top,
      figureBottom: figure.getBoundingClientRect().bottom,
      dossierTop: dossier.getBoundingClientRect().top,
      detailsBottom: details.getBoundingClientRect().bottom,
      detailsScrollHeight: details.scrollHeight,
      detailsClientHeight: details.clientHeight,
    };
  });
  expect(geometry.figureTop).toBeGreaterThanOrEqual(geometry.findingBottom);
  expect(geometry.figureBottom).toBeLessThanOrEqual(geometry.dossierTop + 1);
  expect(geometry.detailsBottom).toBeLessThanOrEqual(geometry.dossierTop + 1);
  expect(geometry.detailsClientHeight).toBeGreaterThanOrEqual(geometry.detailsScrollHeight);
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
      const band = page.getByRole('region', { name: 'Current finding' });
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

test('the finding clears the figure and the stage clears the dossier on short desktop screens', async ({
  page,
}) => {
  const id = await firstItemId(page);
  await page.goto(`items/${id}/#step=intro`);
  const steps = await walkSteps(page, id);
  const unknown = steps.find((step) => step.figure === 'unknown');
  const destinations = ['intro', ...(unknown === undefined ? [] : [unknown.id])];

  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    for (const destination of destinations) {
      await openAtStep(page, `#step=${destination}`);
      const bounds = await page.evaluate(() => {
        const stage = document.querySelector<HTMLElement>('section[aria-label="The stage"]');
        const finding = document.querySelector<HTMLElement>('[aria-label="Current finding"]');
        const figures = stage?.querySelector<HTMLElement>('[class*="figures_"]');
        const dossier = document.querySelector<HTMLElement>('#dossier');
        if (!stage || !finding || !figures || !dossier) {
          throw new Error('the finding, figures and dossier are present');
        }
        const findingBottom = Math.max(
          ...[...finding.children].map((child) => child.getBoundingClientRect().bottom),
        );
        return {
          findingBottom,
          figuresTop: figures.getBoundingClientRect().top,
          stageBottom: stage.getBoundingClientRect().bottom,
          dossierTop: dossier.getBoundingClientRect().top,
        };
      });
      expect(
        bounds.findingBottom,
        `${viewport.width}x${viewport.height} ${destination}: finding clears figures`,
      ).toBeLessThanOrEqual(bounds.figuresTop + 1);
      expect(
        bounds.stageBottom,
        `${viewport.width}x${viewport.height} ${destination}: stage clears dossier`,
      ).toBeLessThanOrEqual(bounds.dossierTop + 1);
    }
  }
});

test('caption band grows around enlarged text instead of clipping it', async ({ page }) => {
  const id = await firstItemId(page);
  await page.goto(`items/${id}/#step=intro`);
  const band = page.getByRole('region', { name: 'Current finding' });
  await expect(band).toBeVisible();
  const before = await band.evaluate((element) => element.getBoundingClientRect().height);

  // Emulate a reader enlarging the caption text in browser preferences.
  await page.addStyleTag({
    content:
      '[aria-label="Current finding"] p { font-size: 2em !important; line-height: 1.25 !important; }',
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

test('unknown answers remain in the finding beside one compact object locator', async ({
  page,
}) => {
  const id = await firstItemId(page);
  await page.goto(`items/${id}/#step=intro`);
  const steps = await walkSteps(page, id);
  const targets = steps.filter((step) => step.figure === 'unknown');
  test.skip(targets.length === 0, 'the study has no unknown finding');

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    for (const target of targets) {
      await openAtStep(page, `#step=${target.id}`);
      const stage = page.getByRole('region', { name: 'The stage' });
      const locator = stage.locator('figure[data-figure="unknown"]');
      await expect(locator).toHaveCount(1);
      await expect(locator).toBeVisible();
      await expect(page.getByRole('region', { name: 'Current finding' })).toContainText(
        await unknownStatementForStep(page, id, target.id),
      );
      const rect = await locator.boundingBox();
      expect(rect?.width ?? 0).toBeGreaterThan(0);
      expect(rect?.height ?? 0).toBeGreaterThan(40);
    }
  }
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
  const partId = target?.id.replace(/^part-/, '') ?? '';
  await partPicker.selectOption(partId);
  await expect(partPicker).toHaveValue(partId);

  const selectedPart = (await partPicker.locator('option:checked').textContent())?.trim();
  const view = page.getByRole('group', { name: `${selectedPart} questions` });
  const maker = view.getByRole('button', { name: 'Maker & factory' });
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
  await expect(page).toHaveURL(new RegExp(`#step=materials-${partId}$`));
});

test('desktop part selector and question tabs keep intrinsic widths without overlapping', async ({
  page,
}) => {
  const id = await firstItemId(page);
  await page.goto(`items/${id}/#step=intro`);
  const steps = await walkSteps(page, id);
  const part = steps.find(
    (step) =>
      step.id.startsWith('part-') &&
      steps.some((candidate) => candidate.id === `materials-${step.id.slice('part-'.length)}`),
  );
  test.skip(part === undefined, 'the study has no part with both Maker and Materials findings');

  for (const width of [900, 1100, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`items/${id}/#step=${part?.id ?? 'intro'}`);
    const controls = page.getByRole('group', { name: 'Study navigation' });
    await expect(controls.getByRole('group', { name: / questions$/ })).toBeVisible();
    const geometry = await controls.evaluate((element) => {
      const selection = element.children.item(0);
      const views = element.children.item(1);
      const picker = element.querySelector('select');
      const position = selection?.querySelector('span');
      const transport = element.children.item(2);
      if (!selection || !views || !picker || !position || !transport) {
        throw new Error('part selector, position and question tabs are present');
      }
      const rect = (node: Element) => {
        const box = node.getBoundingClientRect();
        return { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
      };
      return {
        selection: rect(selection),
        views: rect(views),
        picker: rect(picker),
        position: rect(position),
        controls: rect(element),
        viewportWidth: window.innerWidth,
        selectionWidth: (selection as HTMLElement).scrollWidth,
        selectionClientWidth: (selection as HTMLElement).clientWidth,
        viewsWidth: (views as HTMLElement).scrollWidth,
        viewsClientWidth: (views as HTMLElement).clientWidth,
        actions: [...element.querySelectorAll('button, select')].map(rect),
      };
    });
    const overlaps = (a: typeof geometry.selection, b: typeof geometry.selection) =>
      a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    expect(geometry.selectionWidth, `${width}px selection row intrinsic width`).toBeLessThanOrEqual(
      geometry.selectionClientWidth,
    );
    expect(geometry.viewsWidth, `${width}px question tabs intrinsic width`).toBeLessThanOrEqual(
      geometry.viewsClientWidth,
    );
    expect(overlaps(geometry.selection, geometry.views), `${width}px selection row and tabs`).toBe(
      false,
    );
    expect(
      overlaps(geometry.picker, geometry.position),
      `${width}px part selector and position`,
    ).toBe(false);
    expect(
      geometry.selection.right,
      `${width}px selector row clears question tabs`,
    ).toBeLessThanOrEqual(geometry.views.left + 1);
    for (const [index, action] of geometry.actions.entries()) {
      expect(
        action.left,
        `${width}px action ${index + 1} clears the controls left edge`,
      ).toBeGreaterThanOrEqual(geometry.controls.left - 1);
      expect(
        action.right,
        `${width}px action ${index + 1} stays in the controls`,
      ).toBeLessThanOrEqual(geometry.controls.right + 1);
      expect(
        action.left,
        `${width}px action ${index + 1} stays in the viewport`,
      ).toBeGreaterThanOrEqual(0);
      expect(
        action.right,
        `${width}px action ${index + 1} stays in the viewport`,
      ).toBeLessThanOrEqual(geometry.viewportWidth);
    }
  }
});
