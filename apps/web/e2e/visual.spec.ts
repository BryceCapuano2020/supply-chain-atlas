import { expect, test, type Locator, type Page } from '@playwright/test';

import {
  firstItemId,
  firstPartHash,
  gotoItem,
  nextReaderButton,
  unknownStatementForStep,
  walkSteps,
} from './helpers';

// Visual regression. Runs only in the `visual` project (SCV_VISUAL=1, `make visual`), in the pinned
// Playwright image, so the baselines are one platform's pixels. See docs/CONTRIBUTING.md for how they are
// made and refreshed. Every shot is taken with reduced motion, the fonts loaded, animations finished and
// the caret hidden. The journey starts paused, and the shots never press play.

const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };

test.use({ reducedMotion: 'reduce', colorScheme: 'light', locale: 'en-US', timezoneId: 'UTC' });

/**
 * The page is settled: its fonts are in, its transitions have finished, and the stage has stopped moving.
 * The stage sizes itself from the masthead above it, and that height is measured as the fonts arrive, so
 * the shot waits until four readings in a row agree, then two frames have passed.
 */
async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          resolve();
        });
      });
    });
    await Promise.all(
      document
        .getAnimations()
        .filter((animation) => {
          const endTime = animation.effect?.getComputedTiming().endTime;
          return animation.playState === 'running' && Number.isFinite(endTime);
        })
        .map((animation) => animation.finished.catch(() => undefined)),
    );
    const read = () => {
      const rect = document
        .querySelector('section[aria-label="The stage"]')
        ?.getBoundingClientRect();
      return JSON.stringify([document.body.scrollHeight, rect?.top, rect?.height]);
    };
    let previous = read();
    let agreed = 0;
    for (let attempt = 0; attempt < 100 && agreed < 4; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 150));
      const current = read();
      agreed = current === previous ? agreed + 1 : 0;
      previous = current;
    }
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          resolve();
        });
      });
    });
  });
  await page.waitForLoadState('networkidle');
}

/** Opens the current study at its first traced finding, then settles. */
async function goToPart(page: Page): Promise<void> {
  await gotoItem(page, await firstPartHash(page));
  await settle(page);
}

/**
 * The first reader finding that shows the given figure.
 * The steps are found from the page, so a change in the study moves the shot to the right step rather than
 * breaking it, and the shot's name does not carry a step number that a new study would change.
 */
async function firstStepShowing(page: Page, figure: string): Promise<void> {
  const id = await firstItemId(page);
  const steps = await walkSteps(page, id);
  const target = steps.find(
    (step) =>
      (step.id.startsWith('part-') || step.id.startsWith('materials-')) && step.figure === figure,
  );
  if (target === undefined) throw new Error(`no reader finding shows the ${figure} figure`);
  await page.goto(`items/${id}/#step=${target.id}`);
  await settle(page);
}

/** A shot of one page region, with the caret hidden and animations finished. */
async function expectLocator(locator: Locator, name: string): Promise<void> {
  await expect(locator).toHaveScreenshot(name, { caret: 'hide', animations: 'disabled' });
}

test.describe('catalog', () => {
  test('the catalog home, full page, at desktop width', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1, name: 'Object studies' })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot('catalog-home-desktop.png', {
      fullPage: true,
      caret: 'hide',
      animations: 'disabled',
    });
  });

  test('the catalog home at the top, at phone width', async ({ page }) => {
    await page.setViewportSize(MOBILE);
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1, name: 'Object studies' })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot('catalog-home-mobile.png', {
      caret: 'hide',
      animations: 'disabled',
    });
  });

  test('the not-found page, at desktop width', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto('items/no-such-item-here/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot('not-found-desktop.png', {
      caret: 'hide',
      animations: 'disabled',
    });
  });
});

/** Opens the first item at its intro, at the given size, and waits for the stage and the page to settle. */
async function openItem(page: Page, size: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(size);
  const id = await firstItemId(page);
  await page.goto(`items/${id}/#step=intro`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('[data-figure]').first()).toBeVisible();
  await settle(page);
}

test.describe('item', () => {
  test.beforeEach(async ({ page }) => {
    await openItem(page, DESKTOP);
  });

  test('the item at its intro, at desktop width', async ({ page }) => {
    await expect(page).toHaveScreenshot('item-intro-desktop.png', {
      caret: 'hide',
      animations: 'disabled',
    });
  });

  test('the stage at a traced part finding', async ({ page }) => {
    await goToPart(page);
    await expectLocator(page.getByRole('region', { name: 'The stage' }), 'stage-part-desktop.png');
  });

  test('a globe step: the first step that places a part on the globe', async ({ page }) => {
    await firstStepShowing(page, 'globe');
    await expect(page.locator('[data-figure="globe"]').first()).toBeVisible();
    await expectLocator(page.locator('[data-figure="globe"]').first(), 'globe-step-desktop.png');
  });

  test('globe labels stay clear of the collapsed sites list at desktop width', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await firstStepShowing(page, 'globe');
    const plate = page.locator('[data-figure="globe"]').first();
    const geometry = await plate.evaluate((element) => {
      const labelHost = element.querySelector<HTMLElement>('[class*="labels_"]');
      const disclosure = element.querySelector<HTMLElement>('details');
      if (!labelHost || !disclosure)
        throw new Error('globe labels and site disclosure are present');
      const box = (node: Element) => {
        const rect = node.getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      };
      const disclosureBox = box(disclosure);
      const labels = [...labelHost.children]
        .filter((label): label is HTMLElement => label instanceof HTMLElement)
        .filter((label) => getComputedStyle(label).display !== 'none')
        .map((label) => ({ text: label.textContent.trim(), rect: box(label) }))
        .filter(({ rect }) => rect.right > rect.left && rect.bottom > rect.top);
      const overlaps = labels.filter(
        ({ rect }) =>
          rect.left < disclosureBox.right &&
          rect.right > disclosureBox.left &&
          rect.top < disclosureBox.bottom &&
          rect.bottom > disclosureBox.top,
      );
      return { labels, disclosure: disclosureBox, overlaps };
    });
    expect(geometry.labels.length, 'visible globe labels exist').toBeGreaterThan(0);
    expect(geometry.overlaps, 'visible labels stay above or beside the sites control').toEqual([]);
  });

  test('a chain step: what a part is made of', async ({ page }) => {
    await firstStepShowing(page, 'chain');
    await expectLocator(page.locator('[data-figure="chain"]').first(), 'chain-step-desktop.png');
  });

  test('an unknown step: a compact object locator supports the answer', async ({ page }) => {
    await firstStepShowing(page, 'unknown');
    const id = await firstItemId(page);
    const stepId = new URL(page.url()).hash.replace(/^#step=/, '');
    await expect(page.getByRole('region', { name: 'Current finding' })).toContainText(
      await unknownStatementForStep(page, id, stepId),
    );
    await expectLocator(
      page.getByRole('region', { name: 'The stage' }).locator('figure[data-figure="unknown"]'),
      'unknown-step-desktop.png',
    );
  });

  test('the dossier, the disagreements, the parts, the sources and the method', async ({
    page,
  }) => {
    await goToPart(page);
    await expectLocator(page.locator('#dossier'), 'dossier-desktop.png');
    await expectLocator(page.locator('#parts'), 'parts-desktop.png');
    for (const [id, name] of [
      ['disagreements', 'disagreements'],
      ['sources', 'sources'],
      ['method', 'method'],
    ] as const) {
      const section = page.locator(`#${id}`);
      await expectLocator(section, `${name}-collapsed-desktop.png`);
      await section.locator(':scope > details > summary').click();
      await settle(page);
      await expectLocator(section, `${name}-desktop.png`);
    }
  });

  test('the evidence drawer open on a part', async ({ page }) => {
    await goToPart(page);
    const stage = page.getByRole('region', { name: 'The stage' });
    const evidence = stage.getByRole('button', { name: 'View evidence' });
    for (let attempt = 0; attempt < 8 && !(await evidence.isEnabled()); attempt += 1) {
      const next = nextReaderButton(page);
      if (!(await next.isEnabled())) break;
      await next.click();
    }
    await expect(evidence).toBeEnabled();
    await evidence.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await settle(page);
    await expectLocator(dialog, 'drawer-desktop.png');
  });

  test('the item top at phone width', async ({ page }) => {
    await page.close();
    const phone = await page.context().newPage();
    await openItem(phone, MOBILE);
    await expect(phone).toHaveScreenshot('item-intro-mobile.png', {
      caret: 'hide',
      animations: 'disabled',
    });
  });
});

test.describe('mobile study states', () => {
  test.beforeEach(async ({ page }) => {
    await openItem(page, MOBILE);
  });

  test('the materials chain fits on a phone', async ({ page }) => {
    const id = await firstItemId(page);
    const steps = await walkSteps(page, id);
    const chain = steps.find((step) => step.figure === 'chain');
    test.skip(chain === undefined, 'the study has no materials chain');
    await page.goto(`items/${id}/#step=${chain?.id ?? 'intro'}`);
    await settle(page);
    await expectLocator(page.locator('[data-figure="chain"]').first(), 'chain-step-mobile.png');
  });

  test('an unknown answer and its object locator fit on a phone', async ({ page }) => {
    const id = await firstItemId(page);
    const steps = await walkSteps(page, id);
    const unknownStep = steps.find((step) => step.figure === 'unknown');
    test.skip(unknownStep === undefined, 'the study has no unknown finding');
    await page.goto(`items/${id}/#step=${unknownStep?.id ?? 'intro'}`);
    await settle(page);
    const stepId = unknownStep?.id ?? 'intro';
    await expect(page.getByRole('region', { name: 'Current finding' })).toContainText(
      await unknownStatementForStep(page, id, stepId),
    );
    const locator = page
      .getByRole('region', { name: 'The stage' })
      .locator('figure[data-figure="unknown"]');
    await expect(locator).toHaveCount(1);
    await expectLocator(locator, 'unknown-step-mobile.png');
  });

  test('a selected small part and its evidence drawer fit on a phone', async ({ page }) => {
    const id = await firstItemId(page);
    const steps = await walkSteps(page, id);
    const part = steps.find((step) => step.id.startsWith('part-'));
    test.skip(part === undefined, 'the study has no traced part');
    await page.goto(`items/${id}/#step=${part?.id ?? 'intro'}`);
    await settle(page);
    await expectLocator(
      page.getByRole('region', { name: 'The stage' }),
      'selected-part-mobile.png',
    );
    const evidence = page.getByRole('region', { name: 'The stage' }).getByRole('button', {
      name: 'View evidence',
    });
    if (!(await evidence.isEnabled())) {
      const next = nextReaderButton(page);
      await next.click();
    }
    await expect(evidence).toBeEnabled();
    await evidence.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await settle(page);
    await expectLocator(dialog, 'drawer-mobile.png');
  });
});
