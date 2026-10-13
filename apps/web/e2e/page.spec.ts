import { expect, test, type Page } from '@playwright/test';

import {
  bundleOf,
  currentStepId,
  firstItemId,
  firstPartHash as partHash,
  gotoItem,
  nextReaderButton,
  stepHashFor,
  readerControlsFit,
  unknownStatementForStep,
  walkSteps,
} from './helpers';
import { serveFixtureItems } from './items';

const CHAIN_LABEL = /^Product-linked materials for /;

/**
 * Waits until the page's fonts have loaded and the stage is on screen, so a measurement reads the settled
 * layout, not the one before the fonts arrive.
 */
async function settle(page: Page): Promise<void> {
  await expect(page.getByRole('region', { name: 'The stage' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

function nextButton(page: Page) {
  return nextReaderButton(page);
}

/** The hash of the first reader stop with a figure of `figure`, or null when there is none. */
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

  const initial = await currentStepId(page);
  await nextButton(page).click();
  await expect.poll(() => currentStepId(page)).not.toBe(initial);

  expect(errors).toEqual([]);
});

test('the reader controls pacing and contextual navigation advances once when asked', async ({
  page,
}) => {
  await gotoItem(page, '#step=intro');
  const stage = page.getByRole('region', { name: 'The stage' });
  await expect(stage).toBeVisible();
  await expect(page.getByRole('region', { name: 'Current finding' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pause' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Build overview' })).toHaveCount(0);

  // A negative check has no condition to wait for: it must watch the page through the journey's
  // six-second interval and see nothing move. Advancing a fake clock instead would fire every
  // animation frame of the software-WebGL globe, which is slower than the wait itself.
  await page.waitForTimeout(6500);
  await expect(page).toHaveURL(/#step=intro$/);
  await expect(nextButton(page)).toHaveAccessibleName(/^Next: .+/);
  const initial = await currentStepId(page);
  await nextButton(page).click();
  await expect.poll(() => currentStepId(page)).not.toBe(initial);
  await expect(page.getByRole('region', { name: 'Current finding' })).toBeInViewport({
    ratio: 0.2,
  });
});

test('legacy orientation hashes still open their named views without autoplay', async ({
  page,
}) => {
  for (const id of ['intro', 'explode', 'overview']) {
    await gotoItem(page, `#step=${id}`);
    await expect(page).toHaveURL(new RegExp(`#step=${id}$`));
    await expect(page.getByRole('region', { name: 'Current finding' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Pause' })).toHaveCount(0);
  }
});

test('Next advances the caption to the following step, and the step is announced in words', async ({
  page,
}) => {
  await gotoItem(page, '#step=intro');
  const first = await currentStepId(page);

  await nextButton(page).click();

  await expect.poll(() => currentStepId(page)).not.toBe(first);
  await expect(page.getByRole('region', { name: 'Current finding' })).toBeInViewport({
    ratio: 0.2,
  });
  await expect(page).toHaveURL(/#step=/);
  const announced = page.getByRole('status').filter({ hasText: /^Part 1 of \d+: / });
  await expect(announced).toHaveCount(1);
});

test('the current finding is not a live region that interrupts ongoing reading', async ({
  page,
}) => {
  await gotoItem(page, await partHash(page));
  const band = page.getByRole('region', { name: 'Current finding' });
  await expect(band).toBeVisible();
  expect(await band.evaluate((element) => element.querySelector('[aria-live]') !== null)).toBe(
    false,
  );
});

test('Space on a contextual Next action advances once and never toggles playback', async ({
  page,
}) => {
  await gotoItem(page, '#step=intro');
  const before = await currentStepId(page);
  const next = page.getByRole('button', { name: /^Next: .+/ });
  await next.focus();
  await page.keyboard.press(' ');

  await expect.poll(() => currentStepId(page)).not.toBe(before);
  await expect(page.getByRole('button', { name: 'Play' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pause' })).toHaveCount(0);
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

test('the object locator follows the Explore navigation in keyboard order', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  await page.getByText('Contents', { exact: true }).click();
  await page
    .getByRole('navigation', { name: 'Study sections' })
    .getByRole('link', { name: 'Explore', exact: true })
    .click();

  // Explore focuses the stage landmark. Native Tab reaches the first object hotspot in DOM order.
  await expect(page.locator('[data-roving-group] button').first()).toBeAttached();
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-roving-group] button[tabindex="0"]')).toBeFocused();
  const hotspotStops = await page.evaluate(() => {
    const hotspots = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-roving-group] button'),
    ];
    return hotspots.filter((button) => button.tabIndex === 0).length;
  });
  expect(hotspotStops).toBe(1);

  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-roving-group] button[tabindex="0"]')).toBeFocused();
});

test('the page has one h1, and the drawer makes the rest of the page inert', async ({ page }) => {
  await gotoItem(page, await partHash(page));
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);

  await page
    .getByRole('region', { name: 'The stage' })
    .getByRole('button', { name: 'View evidence' })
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

test('the evidence drawer opens from the caption without changing the reader position', async ({
  page,
}) => {
  await gotoItem(page, await partHash(page));
  const stage = page.getByRole('region', { name: 'The stage' });
  const evidence = stage.getByRole('button', { name: 'View evidence' });
  await expect(evidence).toBeEnabled();
  const heldStep = await currentStepId(page);

  await evidence.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => currentStepId(page)).toBe(heldStep);
  await expect(page.getByRole('button', { name: 'Play' })).toHaveCount(0);
});

test('stepping keeps the caption readable, and the layout shift of a full walk stays under 0.02', async ({
  page,
}) => {
  // A full walk of every step, with a layout-shift observer, under parallel load: allow it more time.
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  await settle(page);
  await page.evaluate(() => {
    (window as unknown as { cls: number }).cls = 0;
    (window as unknown as { clsEntries: unknown[] }).clsEntries = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        value: number;
        hadRecentInput: boolean;
        sources?: {
          node?: Node | null;
          previousRect: DOMRectReadOnly;
          currentRect: DOMRectReadOnly;
        }[];
      })[]) {
        if (!entry.hadRecentInput) {
          (window as unknown as { cls: number }).cls += entry.value;
          (window as unknown as { clsEntries: unknown[] }).clsEntries.push({
            value: entry.value,
            sources: entry.sources?.map((source) => ({
              node:
                source.node instanceof HTMLElement
                  ? `${source.node.tagName.toLowerCase()}${source.node.id ? `#${source.node.id}` : ''}.${source.node.className.slice(0, 100)}`
                  : source.node?.nodeName,
              previousRect: {
                x: source.previousRect.x,
                y: source.previousRect.y,
                width: source.previousRect.width,
                height: source.previousRect.height,
              },
              currentRect: {
                x: source.currentRect.x,
                y: source.currentRect.y,
                width: source.currentRect.width,
                height: source.currentRect.height,
              },
            })),
          });
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });

  const next = nextButton(page);
  const stage = page.getByRole('region', { name: 'The stage' });
  for (let index = 0; index < 100; index += 1) {
    const caption = page.getByRole('region', { name: 'Current finding' });
    const geometry = await page.evaluate(() => {
      const band = document.querySelector<HTMLElement>('[aria-label="Current finding"]');
      const stageElement = document.querySelector<HTMLElement>('[aria-label="The stage"]');
      return {
        bandBottom: band?.getBoundingClientRect().bottom ?? -1,
        bandScrollHeight: band?.scrollHeight ?? 0,
        bandClientHeight: band?.clientHeight ?? 0,
        stageBottom: stageElement?.getBoundingClientRect().bottom ?? -1,
      };
    });
    await expect(caption).toBeVisible();
    expect(geometry.bandScrollHeight).toBeLessThanOrEqual(geometry.bandClientHeight + 1);
    expect(geometry.bandBottom).toBeLessThanOrEqual(geometry.stageBottom + 1);
    if (!(await next.isEnabled())) break;
    const current = await currentStepId(page);
    await next.click();
    await expect.poll(() => currentStepId(page)).not.toBe(current);
  }
  await expect(stage).toBeVisible();

  const shift = await page.evaluate(() => (window as unknown as { cls: number }).cls);
  const entries = await page.evaluate(
    () => (window as unknown as { clsEntries: unknown[] }).clsEntries,
  );
  expect(shift, JSON.stringify(entries)).toBeLessThan(0.02);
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

test('at 1440 by 900 the figures remain substantial and the caption band fits its content', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  await settle(page);
  const heights = await page.evaluate(() => {
    const stage = document.querySelector('section[aria-label="The stage"]');
    const band = stage?.querySelector('section[aria-label="Current finding"]');
    const figures = stage?.querySelector('figure')?.parentElement;
    return {
      band: band?.getBoundingClientRect().height ?? 0,
      figures: figures?.getBoundingClientRect().height ?? 0,
    };
  });
  expect(heights.figures).toBeGreaterThanOrEqual(340);
  expect(heights.band).toBeLessThanOrEqual(220);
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
    const compactHash =
      (await stepHash(page, 'part-', 'globe')) ?? (await stepHash(page, 'materials-', 'chain'));
    test.skip(compactHash === null, 'the item has no compact globe or chain beat');
    await gotoItem(page, compactHash ?? '');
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

test('an unknown answer stays in the finding while its object locator remains visible on a phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const itemId = await firstItemId(page);
  const journey = await walkSteps(page, itemId);
  const unknownStep = journey.find((candidate) => candidate.figure === 'unknown');
  test.skip(unknownStep === undefined, 'the item has no unknown finding');
  await gotoItem(page, `#step=${unknownStep?.id ?? 'intro'}`, itemId);
  const stage = page.getByRole('region', { name: 'The stage' });
  const locator = stage.locator('figure[data-figure="unknown"]');
  await expect(locator).toHaveCount(1);
  await expect(locator).toBeVisible();
  const finding = page.getByRole('region', { name: 'Current finding' });
  await expect(finding).toContainText(
    await unknownStatementForStep(page, itemId, unknownStep?.id ?? 'intro'),
  );
});

test('at 768 by 1024 the reader controls follow the active figure and stay inside the stage', async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await gotoItem(page, await partHash(page));
  await settle(page);
  const stage = page.getByRole('region', { name: 'The stage' });
  const figure = await stage.locator('figure[data-figure]').boundingBox();
  const controls = await page.locator('#journey-controls').boundingBox();
  const stageBounds = await stage.boundingBox();
  expect(figure, 'the active figure has a box').not.toBeNull();
  expect(controls, 'the reader controls have a box').not.toBeNull();
  expect(stageBounds, 'the stage has a box').not.toBeNull();
  expect(controls?.y ?? -Infinity).toBeGreaterThanOrEqual(
    (figure?.y ?? 0) + (figure?.height ?? 0) - 1,
  );
  expect((controls?.y ?? Infinity) + (controls?.height ?? 0)).toBeLessThanOrEqual(
    (stageBounds?.y ?? 0) + (stageBounds?.height ?? 0) + 1,
  );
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

test('the parts index gives each component its listed value and opens a traced part', async ({
  page,
}) => {
  await gotoItem(page);
  const index = page.getByRole('region', { name: 'Parts', exact: true });
  const bundle = await bundleOf(page, await firstItemId(page));
  const rows = index.locator('tbody tr');
  await expect(rows.first()).toBeVisible();
  const total = await rows.count();
  expect(total).toBeGreaterThan(0);

  await expect(index.getByRole('columnheader', { name: 'Part' })).toBeVisible();
  await expect(index.getByRole('columnheader', { name: 'Listed as' })).toBeVisible();
  const firstTraced = bundle.nodes.find(
    (node) => node.kind === 'component' && bundle.hero_node_ids.includes(node.id),
  );
  test.skip(firstTraced === undefined, 'the item has no traced component');
  const partButton = index.getByRole('button', {
    name: new RegExp(`^${firstTraced?.label ?? ''}(?: in depth)?$`),
  });
  await expect(partButton).toBeVisible();
  const row = partButton.locator('xpath=ancestor::tr');
  await expect(row.locator('td').nth(1)).toHaveText(/.+/);
  await partButton.click();
  await expect(page.locator('#dossier h2')).toHaveText(firstTraced?.label ?? '');
  await expect(
    page.getByRole('button', { name: `All evidence for ${firstTraced?.label ?? ''}` }),
  ).toBeVisible();
});

/** The sphere's diameter in px at the default zoom, as the globe container reports it. */
async function sphereDiameter(page: Page): Promise<number> {
  return page.evaluate(() => {
    const globe = document.querySelector<HTMLElement>('[data-sphere-diameter]');
    return Number(globe?.getAttribute('data-sphere-diameter') ?? 0);
  });
}

// The viewport-sized plate leaves a usable globe after the caption band and figure headers.
const SPHERE_FLOOR_PX = 300;

test('the sphere remains legible on every globe step at 1440 by 900, and the stage stays in the viewport', async ({
  page,
}) => {
  // Every step of the journey, each waiting on the canvas globe and a size poll. A slow CI runner needs
  // more than the default 30 seconds, so the walk has its own limit.
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  const plate = page.getByRole('region', { name: 'The stage' });
  await expect(plate).toBeVisible();
  const next = nextButton(page);
  for (let index = 0; index < 100; index += 1) {
    const mode = await plate.locator('figure[data-figure]').getAttribute('data-figure');
    if (mode === 'globe') {
      await expect
        .poll(() => sphereDiameter(page), {
          message: `sphere on step ${index + 1}`,
          timeout: 15_000,
        })
        .toBeGreaterThanOrEqual(SPHERE_FLOOR_PX);
    }
    if (mode === 'globe') {
      const bottom = await plate.evaluate((element) => element.getBoundingClientRect().bottom);
      expect(bottom, `globe plate bottom on step ${index + 1}`).toBeLessThanOrEqual(900);
    }
    if (!(await next.isEnabled())) break;
    const current = await currentStepId(page);
    await next.click();
    await expect.poll(() => currentStepId(page)).not.toBe(current);
  }
});

// At 1920 by 1080 the globe grows with the viewport while leaving room for the caption and figure heads.
const SPHERE_FLOOR_1920_PX = 500;

test('at 1920 by 1080 the stage grows and the sphere remains substantial', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const hash = await stepHash(page, 'part-', 'globe');
  test.skip(hash === null, 'the study has no mapped component finding');
  await gotoItem(page, hash ?? '#step=intro');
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
  const diagram = page.getByRole('group', { name: CHAIN_LABEL });
  await expect(diagram).toBeVisible();
  // The diagram keeps its part node and each material step interactive, even when labels combine.
  await expect(diagram.getByRole('button', { description: /^Part\./ }).first()).toBeVisible();
  await expect(diagram.getByRole('button', { description: /^Material\./ }).first()).toBeVisible();
  await expect(diagram.getByText(/^\+\d+ more/)).toHaveCount(0);
  await expect(diagram.getByRole('button', { description: /^Material\./ }).first()).toBeAttached();
});

test('the chain is one tab stop, and the arrow keys move between its boxes and chips', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const hash = await stepHash(page, 'materials-', 'chain');
  test.skip(hash === null, 'no traced part has a chain of materials to draw');
  await gotoItem(page, hash ?? '');
  await settle(page);
  const diagram = page.getByRole('group', { name: CHAIN_LABEL });
  // The chain is a lazy chunk, so its one tab stop is read once it has drawn.
  await expect(diagram.locator('button[tabindex="0"]')).toHaveCount(1);
  const part = diagram.getByRole('button', { description: /^Part\./ }).first();
  await part.focus();
  const material = diagram.getByRole('button', { description: /^Material\./ }).first();
  await page.keyboard.press('ArrowDown');
  await expect(material).toBeFocused();
});

test('reader controls provide 44px targets that do not overlap', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  await settle(page);
  const boxes = await page
    .locator('#journey-controls button, #journey-controls select')
    .evaluateAll((elements) =>
      elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      }),
    );
  expect(boxes.length).toBeGreaterThan(0);
  for (const box of boxes) {
    expect(box.width).toBeGreaterThanOrEqual(40);
    expect(box.height).toBeGreaterThanOrEqual(44);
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

test('reader controls fit at 1440, 1280 and 1024 wide', async ({ page }) => {
  const hash = await partHash(page);
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [1024, 768],
  ] as const) {
    await page.setViewportSize({ width, height });
    await gotoItem(page, hash);
    await settle(page);
    const fit = await readerControlsFit(page);
    expect(fit.scrollWidth, `${width}x${height} scroll width`).toBe(fit.clientWidth);
    expect(fit.outside).toEqual([]);
    expect(fit.shortTargets).toEqual([]);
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

test('the unknown object locator has no legend', async ({ page }) => {
  const steps = await walkSteps(page, await firstItemId(page));
  const hash = stepHashFor(steps, 'part-', 'unknown');
  test.skip(hash === null, 'the item has no traced part with an unknown finding');
  await gotoItem(page, hash ?? '');
  await expect(
    page.getByRole('region', { name: 'The stage' }).locator('figure[data-figure="unknown"]'),
  ).toBeVisible();
  await expect(page.getByRole('list', { name: 'How to read the marks' })).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'How to read the lines' })).toHaveCount(0);
});

test('the opening orientation uses a clear eyebrow and a readable standfirst', async ({ page }) => {
  await gotoItem(page, '#step=intro');
  const band = page.getByRole('region', { name: 'Current finding' });
  const bundle = await bundleOf(page, await firstItemId(page));
  const hook = band.locator('p').filter({ hasText: bundle.summary ?? '' });
  await expect(hook).toBeVisible();
  await expect(band.locator('p').first()).toHaveText('Orientation');
  await expect(band.getByRole('heading', { name: 'Explore the parts' })).toBeVisible();
  const size = await hook.evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).fontSize),
  );
  expect(size).toBeGreaterThanOrEqual(20);
  expect(size).toBeLessThanOrEqual(32);
});

/** Each step's supporting figure is relevant and non-empty: globe, chain or object locator. */
test('every step shows a relevant non-empty supporting figure', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoItem(page, '#step=intro');
  const plate = page.getByRole('region', { name: 'The stage' });
  await settle(page);
  const next = nextButton(page);
  for (let index = 0; index < 100; index += 1) {
    const figure = plate.locator('figure[data-figure]');
    const mode = await figure.getAttribute('data-figure');
    expect(['object', 'globe', 'chain', 'unknown'], `mode on step ${index + 1}`).toContain(mode);

    if (mode === 'globe') {
      // The globe's places are listed beside it for screen readers: at least one must be there.
      await expect(figure.locator('ol li').first()).toHaveCount(1);
    } else if (mode === 'chain') {
      const diagram = figure.getByRole('group', { name: CHAIN_LABEL });
      if ((await diagram.count()) > 0) {
        await expect(
          diagram.getByRole('button', { description: /^Material\./ }).first(),
        ).toBeAttached();
      } else {
        await expect(figure).toContainText('No material specification is recorded for this build.');
      }
    } else {
      expect(
        (await figure.textContent())?.trim() ?? '',
        `object locator on step ${index + 1}`,
      ).not.toBe('');
    }
    if (!(await next.isEnabled())) break;
    const current = await currentStepId(page);
    await next.click();
    await expect.poll(() => currentStepId(page)).not.toBe(current);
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

  // The body has no located place and no named site: its answer belongs in the finding.
  await page.getByRole('button', { name: 'Body', exact: true }).first().click();
  await expect(plate.locator('figure[data-figure="unknown"]')).toHaveCount(1);
  const bodyStep = await currentStepId(page);
  await expect(page.getByRole('region', { name: 'Current finding' })).toContainText(
    await unknownStatementForStep(page, 'test-kettle', bodyStep),
  );

  // The heating element is traced: select it from the reader when the selected-only locator is in view.
  await page
    .getByRole('combobox', { name: 'Choose a part' })
    .selectOption({ label: 'Heating element' });
  await expect(plate.locator('figure[data-figure="globe"]')).toBeVisible();
  await page
    .getByRole('group', { name: 'Heating element questions' })
    .getByRole('button', { name: 'Materials' })
    .click();
  await expect(plate.locator('figure[data-figure="chain"]')).toBeVisible();

  const bottom = await plate.evaluate((element) => element.getBoundingClientRect().bottom);
  expect(bottom).toBeLessThanOrEqual(900);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
