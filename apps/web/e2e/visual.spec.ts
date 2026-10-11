import { expect, test, type Locator, type Page } from '@playwright/test';

import { firstItemId, walkSteps } from './helpers';

// Visual regression. Runs only in the `visual` project (SCV_VISUAL=1, `make visual`), in the pinned
// Playwright image, so the baselines are one platform's pixels. See docs/CONTRIBUTING.md for how they are
// made and refreshed. Every shot is taken with reduced motion, the fonts loaded, animations finished and
// the caret hidden. The journey starts paused, and the shots never press play.

const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };

test.use({ reducedMotion: 'reduce', colorScheme: 'light', locale: 'en-US', timezoneId: 'UTC' });

/**
 * The page is settled: its fonts are in, its animations have finished, and the stage has stopped moving.
 * The stage sizes itself from the masthead above it, and that height is measured as the fonts arrive, so
 * the shot waits until four readings in a row agree, then two frames have passed.
 */
async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      document.getAnimations().map((animation) => animation.finished.catch(() => undefined)),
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

/** The step counter's current number, from "03 / 11". */
async function currentStep(page: Page): Promise<number> {
  const text = await page
    .getByRole('region', { name: 'Current step' })
    .getByText(/^\d{2} \/ \d{2}$/)
    .textContent();
  return Number((text ?? '').split('/')[0]?.trim());
}

/** The figure the stage shows: globe, chain or unknown. */
async function figureOf(page: Page): Promise<string | null> {
  return page.locator('[data-figure]').first().getAttribute('data-figure');
}

/** Presses Next until the journey is on the step with the given number (1 based), then settles. */
async function goToStep(page: Page, step: number): Promise<void> {
  while ((await currentStep(page)) < step) {
    await page.getByRole('button', { name: 'Next step', exact: true }).click();
  }
  await settle(page);
}

/**
 * The first step from the third on (the intro and the exploded view come first) that shows the given figure.
 * The steps are found from the page, so a change in the study moves the shot to the right step rather than
 * breaking it, and the shot's name does not carry a step number that a new study would change.
 */
async function firstStepShowing(page: Page, figure: string): Promise<void> {
  const total = Number(
    (
      await page
        .getByRole('region', { name: 'Current step' })
        .getByText(/^\d{2} \/ \d{2}$/)
        .textContent()
    )
      ?.split('/')[1]
      ?.trim(),
  );
  for (let step = 3; step <= total; step++) {
    await goToStep(page, step);
    if ((await figureOf(page)) === figure) {
      return;
    }
  }
  throw new Error(`no step of the study shows the ${figure} figure`);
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

  test('the stage at a part, with the stepper naming the part and its two beats', async ({
    page,
  }) => {
    await goToStep(page, 3);
    await expectLocator(page.getByRole('region', { name: 'The stage' }), 'stage-part-desktop.png');
  });

  test('a globe step: the first step that places a part on the globe', async ({ page }) => {
    await firstStepShowing(page, 'globe');
    await expect(page.locator('[data-figure="globe"]').first()).toBeVisible();
    await expectLocator(page.locator('[data-figure="globe"]').first(), 'globe-step-desktop.png');
  });

  test('a chain step: what a part is made of', async ({ page }) => {
    await firstStepShowing(page, 'chain');
    await expectLocator(page.locator('[data-figure="chain"]').first(), 'chain-step-desktop.png');
  });

  test('an unknown step: a plate that states the gap', async ({ page }) => {
    await firstStepShowing(page, 'unknown');
    await expectLocator(
      page.locator('[data-figure="unknown"]').first(),
      'unknown-step-desktop.png',
    );
  });

  test('the dossier, the disagreements, the parts, the sources and the method', async ({
    page,
  }) => {
    // Step 3 is the first part's "who makes it" beat, so the dossier is the first part's.
    await goToStep(page, 3);
    await expectLocator(page.locator('#dossier'), 'dossier-desktop.png');
    await expectLocator(page.locator('#disagreements'), 'disagreements-desktop.png');
    await expectLocator(page.locator('#parts'), 'parts-desktop.png');
    await expectLocator(page.locator('#sources'), 'sources-desktop.png');
    await expectLocator(page.locator('#method'), 'method-desktop.png');
  });

  test('the evidence drawer open on a part', async ({ page }) => {
    await goToStep(page, 3);
    const caption = page.getByRole('region', { name: 'Current step' });
    const evidence = caption.getByRole('button', { name: 'View evidence' });
    for (let attempt = 0; attempt < 8 && !(await evidence.isEnabled()); attempt += 1) {
      await page.getByRole('button', { name: 'Next step', exact: true }).click();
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

  test('an unknown plate and its expanded questions fit on a phone', async ({ page }) => {
    const id = await firstItemId(page);
    const steps = await walkSteps(page, id);
    const unknownStep = steps.find((step) => step.figure === 'unknown');
    test.skip(unknownStep === undefined, 'the study has no unknown plate');
    await page.goto(`items/${id}/#step=${unknownStep?.id ?? 'intro'}`);
    await settle(page);
    const unknown = page.locator('[data-mode="unknown"]');
    await expectLocator(unknown, 'unknown-step-mobile.png');
    const showAll = unknown.getByRole('button', { name: /^Show all \d+ open questions$/ });
    test.skip((await showAll.count()) === 0, 'the unknown plate has no expandable question list');
    await showAll.click();
    await settle(page);
    await expectLocator(unknown, 'unknown-expanded-mobile.png');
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
    const evidence = page.getByRole('region', { name: 'Current step' }).getByRole('button', {
      name: 'View evidence',
    });
    if (!(await evidence.isEnabled())) {
      const next = page.getByRole('button', { name: 'Next step', exact: true });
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
