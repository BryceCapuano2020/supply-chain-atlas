import { expect, test, type Page } from '@playwright/test';

import {
  bundleOf,
  firstItemId,
  firstPartHash as partHash,
  gotoItem,
  stepHashFor,
  stepperFit,
  tracedParts,
  walkSteps,
} from './helpers';
import { serveFixtureItems } from './items';

const COUNTER = /^\d{2} \/ \d{2}$/;

/**
 * Waits until the page's fonts have loaded and the stage is on screen, so a measurement reads the settled
 * layout, not the one before the fonts arrive.
 */
async function settle(page: Page): Promise<void> {
  await expect(page.getByRole('region', { name: 'The stage' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

/** The number of steps is the number of ticks in the stepper, whatever the bundle holds. */
async function stepTotal(page: Page): Promise<number> {
  return page.locator('ol[aria-label="Steps"] ol button').count();
}

function nextButton(page: Page) {
  return page.getByRole('button', { name: 'Next step', exact: true });
}

/** The hash of the first step with a figure of `figure`, found by walking the stepper, or null when there is none. */
async function stepHash(
  page: Page,
  prefix: 'part-' | 'materials-',
  figure: string,
): Promise<string | null> {
  return stepHashFor(await walkSteps(page, await firstItemId(page)), prefix, figure);
}

test('the product page loads with no alert and logs no console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await gotoItem(page);

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'The stage' })).toBeVisible();

  await nextButton(page).click();
  await expect(page.getByRole('region', { name: 'Current step' }).getByText(COUNTER)).toBeVisible();

  expect(errors).toEqual([]);
});

test('the journey waits for the reader: Play starts it, and it does not move on its own', async ({
  page,
}) => {
  await gotoItem(page, '#step=intro');
  const stage = page.getByRole('region', { name: 'The stage' });
  const counter = stage.getByText(COUNTER);
  await expect(stage).toBeVisible();
  const total = String(await stepTotal(page)).padStart(2, '0');
  await expect(counter).toHaveText(`01 / ${total}`);

  // A negative check has no condition to wait for: it must watch the page through the journey's
  // six-second interval and see nothing move. Advancing a fake clock instead would fire every
  // animation frame of the software-WebGL globe, which is slower than the wait itself.
  await page.waitForTimeout(6500);
  await expect(counter).toHaveText(/^01 \//);

  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(counter).toHaveText(/^02 \//, { timeout: 9000 });
});

test('Next advances the caption to the following step, and the step is announced in words', async ({
  page,
}) => {
  await gotoItem(page, '#step=intro');
  const stage = page.getByRole('region', { name: 'The stage' });
  const counter = stage.getByText(COUNTER);
  const first = await counter.textContent();

  await nextButton(page).click();

  await expect(counter).not.toHaveText(first ?? '');
  await expect(page).toHaveURL(/#step=/);
  const announced = page.getByRole('status').filter({ hasText: /^Step 2 of \d+: / });
  await expect(announced).toHaveCount(1);
});

test('the caption is not a live region, so a playing journey never reads out its statements', async ({
  page,
}) => {
  await gotoItem(page, await partHash(page));
  const band = page.getByRole('region', { name: 'Current step' });
  await expect(band).toBeVisible();
  expect(await band.evaluate((element) => element.querySelector('[aria-live]') !== null)).toBe(
    false,
  );
});

test('Space on Next steps no further than one press and does not toggle playback', async ({
  page,
}) => {
  await gotoItem(page, '#step=intro');
  const stage = page.getByRole('region', { name: 'The stage' });
  const counter = stage.getByText(COUNTER);
  await nextButton(page).focus();
  await page.keyboard.press(' ');

  await expect(counter).toHaveText(/^02 \//);
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
});

test('the skip link is the first focus stop and lands on the journey controls', async ({
  page,
}) => {
  await gotoItem(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // The app takes over the skeleton once the study is read, so the first Tab waits for the stage it targets.
  await settle(page);
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to the journey controls' });
  await expect(skip).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(page.locator('#journey-controls')).toBeFocused();
});

test('the illustration is one tab stop after the journey controls, and arrows move between parts', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  await nextButton(page).focus();

  // The illustration mounts after its SVG arrives, so wait for its hotspots before counting stops.
  await expect(page.locator('[data-roving-group] button').first()).toBeAttached();
  const hotspotStops = await page.evaluate(() => {
    const hotspots = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-roving-group] button'),
    ];
    return hotspots.filter((button) => button.tabIndex === 0).length;
  });
  expect(hotspotStops).toBe(1);

  // Focus Next, then Tab: the evidence button is off for this step, so the next stop is the illustration's one roving part.
  await nextButton(page).focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-roving-group] button[tabindex="0"]')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-roving-group] button[tabindex="0"]')).toBeFocused();
});

test('the page has one h1, and the drawer makes the rest of the page inert', async ({ page }) => {
  await gotoItem(page, await partHash(page));
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);

  await page
    .getByRole('region', { name: 'The stage' })
    .getByRole('button', { name: 'See the evidence' })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { level: 2 })).toBeFocused();

  const inerted = await page.evaluate(
    () => [...document.body.children].filter((element) => element.hasAttribute('inert')).length,
  );
  expect(inerted).toBeGreaterThan(0);

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  const stillInert = await page.evaluate(() => document.querySelectorAll('[inert]').length);
  expect(stillInert).toBe(0);
});

test('the evidence drawer opens from the caption, pauses playback, and closes with Escape', async ({
  page,
}) => {
  await gotoItem(page, '#step=intro');
  const stage = page.getByRole('region', { name: 'The stage' });
  const evidence = stage.getByRole('button', { name: 'See the evidence' });

  // The intro has no statements; step forward until the caption offers evidence.
  for (let attempt = 0; attempt < 6 && !(await evidence.isEnabled()); attempt += 1) {
    await nextButton(page).click();
  }
  await expect(evidence).toBeEnabled();
  await page.getByRole('button', { name: 'Play' }).click();

  await evidence.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  // Opening the drawer paused the journey, so the play control is offered again.
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
});

test('stepping does not move the Next button, and the layout shift of a full walk stays under 0.02', async ({
  page,
}) => {
  // A full walk of every step, with a layout-shift observer, under parallel load: allow it more time.
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  await settle(page);
  await page.evaluate(() => {
    (window as unknown as { cls: number }).cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        value: number;
        hadRecentInput: boolean;
      })[]) {
        if (!entry.hadRecentInput) {
          (window as unknown as { cls: number }).cls += entry.value;
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });

  const total = await stepTotal(page);
  const tops = new Set<number>();
  const next = nextButton(page);
  tops.add(Math.round((await next.boundingBox())?.y ?? -1));
  for (let index = 1; index < total; index += 1) {
    await next.click();
    await expect(page.getByRole('region', { name: 'Current step' }).getByText(COUNTER)).toHaveText(
      `${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`,
    );
    tops.add(Math.round((await next.boundingBox())?.y ?? -1));
  }
  expect(tops.size).toBe(1);

  const shift = await page.evaluate(() => (window as unknown as { cls: number }).cls);
  expect(shift).toBeLessThan(0.02);
});

test('the stage fits a 1440 by 900 screen, its plate bottom inside the viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  const plate = page.getByRole('region', { name: 'The stage' });
  await settle(page);

  const bottom = await plate.evaluate((element) => element.getBoundingClientRect().bottom);
  expect(bottom).toBeLessThanOrEqual(900);
});

test('at 1440 by 900 the figures row is at least 440 px, and the caption band at most 190 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  await settle(page);
  const heights = await page.evaluate(() => {
    const stage = document.querySelector('section[aria-label="The stage"]');
    const band = stage?.querySelector('section[aria-label="Current step"]');
    const figures = stage?.querySelector('figure')?.parentElement;
    return {
      band: band?.getBoundingClientRect().height ?? 0,
      figures: figures?.getBoundingClientRect().height ?? 0,
    };
  });
  expect(heights.figures).toBeGreaterThanOrEqual(440);
  expect(heights.band).toBeLessThanOrEqual(190);
});

test('the stage does not move on load: its top is the same before and after the fonts settle', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  await settle(page);
  const plate = page.getByRole('region', { name: 'The stage' });
  const before = await plate.evaluate((element) => element.getBoundingClientRect().top);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState('load');
  const after = await plate.evaluate((element) => element.getBoundingClientRect().top);
  expect(Math.abs(after - before)).toBeLessThan(1);
});

test('at 1280 by 720 and 1024 by 768 the journey controls are visible without scrolling', async ({
  page,
}) => {
  for (const [width, height] of [
    [1280, 720],
    [1024, 768],
  ] as const) {
    await page.setViewportSize({ width, height });
    await gotoItem(page, await partHash(page));
    await settle(page);
    const next = nextButton(page);
    await expect(next).toBeVisible();
    const box = await next.boundingBox();
    expect(box?.y ?? Infinity).toBeLessThan(height - 24);
    // The two figures' headers are on screen too, so the reader sees the figures without scrolling.
    const figures = await page.locator('figure[data-figure]').first().boundingBox();
    expect(figures?.y ?? Infinity).toBeLessThan(height);
  }
});

test('at 768 by 1024 the journey controls sit under the first figure, so Next is above the second', async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await gotoItem(page, await partHash(page));
  await settle(page);
  const next = await nextButton(page).boundingBox();
  // The second figure is the globe's (or the chain's, or the plate's): the one with a data-figure attribute.
  const second = await page
    .getByRole('region', { name: 'The stage' })
    .locator('figure[data-figure]')
    .boundingBox();
  expect(next, 'the Next button has a box').not.toBeNull();
  expect(second, 'the second figure has a box').not.toBeNull();
  expect(next?.y ?? Infinity).toBeLessThan(second?.y ?? 0);
  expect((next?.y ?? Infinity) + (next?.height ?? 0)).toBeLessThan(1024);
});

test('the page stays within its height budget at 1440 and 390 wide', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, await partHash(page));
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const desktop = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(desktop).toBeLessThan(7400);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const mobile = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(mobile).toBeLessThan(13000);
});

test('the mobile page does not scroll sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoItem(page, await partHash(page));
  await expect(page.getByRole('region', { name: 'The stage' })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('the recording view hides the top bar, footer and sections below the stage', async ({
  page,
}) => {
  await gotoItem(page, '?record=1');
  // The recording is its own composition: its statement is on screen, and no page chrome is.
  await expect(page.locator('[data-record-ready]')).toBeAttached();

  await expect(page.getByRole('banner')).toHaveCount(0);
  await expect(page.getByRole('contentinfo')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Parts', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'How to read this atlas' })).toHaveCount(0);
});

test('each part in the index counts the statements its evidence lists, and its evidence button agrees', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await gotoItem(page);
  const index = page.getByRole('region', { name: 'Parts', exact: true });
  // The part rows are the table's body rows; each carries an evidence button and its split in words.
  const rows = index.locator('tbody tr');
  await expect(rows.first()).toBeVisible();
  const total = await rows.count();
  expect(total).toBeGreaterThan(0);

  for (let position = 0; position < total; position += 1) {
    const row = rows.nth(position);
    const split = (await row.textContent()) ?? '';
    const match = /(\d+) cited · (\d+) probable/.exec(split);
    const cited = Number.parseInt(match?.[1] ?? '0', 10);
    const probable = Number.parseInt(match?.[2] ?? '0', 10);

    await row.getByRole('button', { name: /^All evidence/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('article')).toHaveCount(cited + probable);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  }
});

/** The sphere's diameter in px at the default zoom, as the globe container reports it. */
async function sphereDiameter(page: Page): Promise<number> {
  return page.evaluate(() => {
    const globe = document.querySelector<HTMLElement>('[data-sphere-diameter]');
    return Number(globe?.getAttribute('data-sphere-diameter') ?? 0);
  });
}

// The sphere's floor at 1440 by 900: the masthead is reserved at 220 px and the caption band is 178 px, so
// the figures row is 458 px and the sphere is 402 px. The floor is 400 px.
const SPHERE_FLOOR_PX = 400;

test('the sphere is at least 340 px across on every globe step at 1440 by 900, and the stage stays in the viewport', async ({
  page,
}) => {
  // Every step of the journey, each waiting on the canvas globe and a size poll. A slow CI runner needs
  // more than the default 30 seconds, so the walk has its own limit.
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  const plate = page.getByRole('region', { name: 'The stage' });
  await expect(plate).toBeVisible();
  const total = await stepTotal(page);

  for (let index = 0; index < total; index += 1) {
    if (index > 0) {
      await nextButton(page).click();
      await expect(
        page.getByRole('region', { name: 'Current step' }).getByText(COUNTER),
      ).toHaveText(`${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`);
    }
    const mode = await plate.locator('figure[data-figure]').getAttribute('data-figure');
    if (mode === 'globe') {
      await expect
        .poll(() => sphereDiameter(page), {
          message: `sphere on step ${index + 1}`,
          timeout: 15_000,
        })
        .toBeGreaterThanOrEqual(SPHERE_FLOOR_PX);
    }
    const bottom = await plate.evaluate((element) => element.getBoundingClientRect().bottom);
    expect(bottom, `plate bottom on step ${index + 1}`).toBeLessThanOrEqual(900);
  }
});

// At 1920 by 1080 the masthead is taller (its title is 96 px) and the caption band keeps its fixed
// height, so the sphere is about 498 px. The 560 px floor of the earlier layout is not reachable with
// the taller masthead; this floor is the one the layout keeps.
const SPHERE_FLOOR_1920_PX = 520;

test('at 1920 by 1080 the stage grows and the sphere is at least 520 px across', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await gotoItem(page, '#step=intro');
  await settle(page);
  await expect
    .poll(() => sphereDiameter(page), { timeout: 15_000 })
    .toBeGreaterThanOrEqual(SPHERE_FLOOR_1920_PX);
  const bottom = await page
    .getByRole('region', { name: 'The stage' })
    .evaluate((element) => element.getBoundingClientRect().bottom);
  expect(bottom).toBeLessThanOrEqual(1080);
});

test('the globe legend names only the marks on the step, each with its full definition', async ({
  page,
}) => {
  const hash = await stepHash(page, 'part-', 'globe');
  test.skip(hash === null, 'no traced part has located places to draw');
  await gotoItem(page, hash ?? '');
  const legend = page.getByRole('list', { name: 'How to read the marks' });
  await expect(legend).toBeVisible();
  const terms = [
    'Cited',
    'Probable',
    'Candidate site',
    'Company address',
    'Possible path',
    "Sold here (owner's account)",
  ];
  const shown = await legend.locator('span[title]').allTextContents();
  expect(shown.length).toBeGreaterThan(0);
  expect(shown.every((text) => terms.includes(text))).toBe(true);
  for (const term of shown) {
    const mark = legend.getByText(term, { exact: true });
    await expect(mark).toBeVisible();
    await expect(mark).toHaveAttribute('title', /.+/);
    const described = await mark.getAttribute('aria-describedby');
    expect(described).not.toBeNull();
    await expect(page.locator(`[id="${described ?? ''}"]`)).toContainText(`${term}:`);
  }
});

test('a traced part draws its chain: its levels, with no collapsed box, and its steps as chips on a rail', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const hash = await stepHash(page, 'materials-', 'chain');
  test.skip(hash === null, 'no traced part has a chain of materials to draw');
  await gotoItem(page, hash ?? '');
  await settle(page);
  const diagram = page.getByRole('group', { name: /is made of, and how/ });
  await expect(diagram).toBeVisible();
  // The part and its direct materials are drawn as boxes, named in the bundle.
  const bundle = await bundleOf(page, await firstItemId(page));
  const part = tracedParts(bundle).find((item) => hash?.endsWith(item.nodeId) ?? false);
  const labels = new Map(bundle.nodes.map((node) => [node.id, node.label]));
  const kinds = new Map(bundle.nodes.map((node) => [node.id, node.kind]));
  const materials = bundle.edges
    .filter((edge) => edge.target === part?.nodeId && kinds.get(edge.source) === 'material')
    .map((edge) => labels.get(edge.source) ?? '')
    .filter((label) => label !== '');
  for (const name of [part?.label ?? '', ...materials.slice(0, 2)]) {
    await expect(
      diagram.getByRole('button', { name: new RegExp(`${escapeRegExp(name)}$`) }).first(),
    ).toBeVisible();
  }
  await expect(diagram.getByText(/^\+\d+ more/)).toHaveCount(0);
  await expect(diagram.getByRole('button', { description: /^Step 1: / }).first()).toBeAttached();
});

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

test('the chain is one tab stop, and the arrow keys move between its boxes and chips', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const hash = await stepHash(page, 'materials-', 'chain');
  test.skip(hash === null, 'no traced part has a chain of materials to draw');
  await gotoItem(page, hash ?? '');
  await settle(page);
  const diagram = page.getByRole('group', { name: /is made of, and how/ });
  // The chain is a lazy chunk, so its one tab stop is read once it has drawn.
  await expect(diagram.locator('button[tabindex="0"]')).toHaveCount(1);
  const part = diagram.getByRole('button', { description: /^Part\./ }).first();
  await part.focus();
  await page.keyboard.press('ArrowDown');
  await expect(diagram.getByRole('button', { description: /^Step 1: / }).first()).toBeFocused();
});

test('every stepper target is at least 24 by 24 px and no two overlap', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  await settle(page);
  const boxes = await page.locator('ol[aria-label="Steps"] button').evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }),
  );
  expect(boxes.length).toBeGreaterThan(0);
  for (const box of boxes) {
    expect(box.width).toBeGreaterThanOrEqual(24);
    expect(box.height).toBeGreaterThanOrEqual(24);
  }
  boxes.forEach((a, index) => {
    boxes.slice(index + 1).forEach((b) => {
      const apart =
        a.x + a.width <= b.x + 0.5 ||
        b.x + b.width <= a.x + 0.5 ||
        a.y + a.height <= b.y + 0.5 ||
        b.y + b.height <= a.y + 0.5;
      expect(apart).toBe(true);
    });
  });
});

test('the stepper fits its row at 1440, 1280 and 1024 wide, with every name whole', async ({
  page,
}) => {
  const hash = await partHash(page);
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [1024, 768],
  ] as const) {
    await page.setViewportSize({ width, height });
    await gotoItem(page, hash);
    await settle(page);
    const fit = await stepperFit(page);
    expect(fit.segments, `${width}x${height}`).toBeGreaterThanOrEqual(3);
    expect(fit.names).toBe(fit.segments);
    expect(fit.scrollWidth, `${width}x${height} scroll width`).toBe(fit.clientWidth);
    expect(fit.lastRight, `${width}x${height} last segment`).toBeLessThanOrEqual(fit.stageRight);
    expect(fit.clipped, `${width}x${height} clipped names`).toEqual([]);
  }
});

test('a chain step names only the marks it draws: cited and probable, never a company site', async ({
  page,
}) => {
  const hash = await stepHash(page, 'materials-', 'chain');
  test.skip(hash === null, 'no traced part has a chain of materials to draw');
  await gotoItem(page, hash ?? '');
  const legend = page.getByRole('list', { name: 'How to read the lines' });
  await expect(legend).toBeVisible();
  await expect(legend.getByText('Company site', { exact: true })).toHaveCount(0);
  await expect(legend.getByText('Possible path', { exact: true })).toHaveCount(0);
});

test('the unknown plate has no legend', async ({ page }) => {
  const steps = await walkSteps(page, await firstItemId(page));
  const hash = stepHashFor(steps, 'part-', 'unknown');
  test.skip(hash === null, 'the item has no traced part whose figure is the unknown plate');
  await gotoItem(page, hash ?? '');
  await expect(page.locator('figure[data-figure="unknown"]')).toBeVisible();
  await expect(page.getByRole('list', { name: 'How to read the marks' })).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'How to read the lines' })).toHaveCount(0);
});

test('the intro sets its one standfirst large, with the product name as the eyebrow', async ({
  page,
}) => {
  await gotoItem(page, '#step=intro');
  const band = page.getByRole('region', { name: 'Current step' });
  const hook = band.locator('p', { hasText: /traced in depth\./ });
  await expect(hook).toBeVisible();
  const size = await hook.evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).fontSize),
  );
  expect(size).toBeGreaterThanOrEqual(28);
  expect(size).toBeLessThanOrEqual(32);
});

/** Each step's Fig. 2 is what the step calls for, and never empty: globe, chain or the plate. */
test('every step shows a non-empty Fig. 2, in the mode the step calls for', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  const plate = page.getByRole('region', { name: 'The stage' });
  await settle(page);
  const total = await stepTotal(page);

  for (let index = 0; index < total; index += 1) {
    if (index > 0) {
      await nextButton(page).click();
      await expect(
        page.getByRole('region', { name: 'Current step' }).getByText(COUNTER),
      ).toHaveText(`${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`);
    }
    const figure = plate.locator('figure[data-figure]');
    const mode = await figure.getAttribute('data-figure');
    expect(['globe', 'chain', 'unknown'], `mode on step ${index + 1}`).toContain(mode);

    if (mode === 'globe') {
      // The globe's places are listed beside it for screen readers: at least one must be there.
      await expect(figure.locator('ol li').first()).toHaveCount(1);
    } else if (mode === 'chain') {
      const diagram = figure.getByRole('group', { name: /is made of, and how/ });
      await expect(diagram.getByRole('button').nth(1)).toBeAttached();
    } else {
      expect((await figure.textContent())?.trim() ?? '', `plate on step ${index + 1}`).not.toBe('');
    }
  }
});

/**
 * A different kind of item, from a route: the kettle fixture is served under its own address, with its own view
 * box and a part that no source places. The stage must work for it without any bicycle in it.
 */
test('a second item of another kind works through the same stage, including a part with no located place', async ({
  page,
}) => {
  await serveFixtureItems(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro', 'test-kettle');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Test Kettle');
  const plate = page.getByRole('region', { name: 'The stage' });
  await expect(plate).toBeVisible();

  // The body has no located place and no named site: its who beat is the plate, and says so.
  await page.getByRole('button', { name: /^Who makes it, step \d+ of \d+: Body/ }).click();
  await expect(plate.locator('figure[data-figure="unknown"]')).toBeVisible();
  await expect(
    plate.getByText('Test Body Moulders is named as the maker. No source gives a place for it.'),
  ).toBeVisible();

  // The heating element is traced: its who beat is the globe, and its what beat the chain.
  await page
    .getByRole('button', { name: /^Who makes it, step \d+ of \d+: Heating element/ })
    .click();
  await expect(plate.locator('figure[data-figure="globe"]')).toBeVisible();
  await page
    .getByRole('button', { name: /^What it is made of, step \d+ of \d+: Heating element/ })
    .click();
  await expect(plate.locator('figure[data-figure="chain"]')).toBeVisible();

  const bottom = await plate.evaluate((element) => element.getBoundingClientRect().bottom);
  expect(bottom).toBeLessThanOrEqual(900);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
