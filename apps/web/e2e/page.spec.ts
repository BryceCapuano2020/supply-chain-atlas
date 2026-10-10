import { expect, test, type Page } from '@playwright/test';

const COUNTER = /^\d{2} \/ \d{2}$/;

/** The number of steps is the number of dots in the journey, whatever the bundle holds. */
async function stepTotal(page: Page): Promise<number> {
  return page.locator('ol[aria-label="Steps"] li').count();
}

function nextButton(page: Page) {
  return page.getByRole('button', { name: 'Next', exact: true });
}

test('the product page loads with no alert and logs no console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'The stage' })).toBeVisible();

  await nextButton(page).click();
  await expect(page.getByRole('region', { name: 'Current step' }).getByText(COUNTER)).toBeVisible();

  expect(errors).toEqual([]);
});

test('the journey waits for the reader: Play the journey starts it, and it does not move on its own', async ({
  page,
}) => {
  await page.goto('/#step=intro');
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

  await page.getByRole('button', { name: 'Play the journey' }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(counter).toHaveText(/^02 \//, { timeout: 9000 });
});

test('Next advances the caption to the following step, and the step is announced in words', async ({
  page,
}) => {
  await page.goto('/#step=intro');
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
  await page.goto('/#step=part-frame');
  const band = page.getByRole('region', { name: 'Current step' });
  await expect(band).toBeVisible();
  expect(await band.evaluate((element) => element.querySelector('[aria-live]') !== null)).toBe(
    false,
  );
});

test('Space on Next steps no further than one press and does not toggle playback', async ({
  page,
}) => {
  await page.goto('/#step=intro');
  const stage = page.getByRole('region', { name: 'The stage' });
  const counter = stage.getByText(COUNTER);
  await nextButton(page).focus();
  await page.keyboard.press(' ');

  await expect(counter).toHaveText(/^02 \//);
  await expect(page.getByRole('button', { name: 'Play the journey' })).toBeVisible();
});

test('the skip link is the first focus stop and lands on the journey controls', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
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
  await page.goto('/#step=intro');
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

  // Focus the last step dot, then Tab: the next stop is the illustration's one roving part.
  await page
    .getByRole('button', { name: /^Step \d+:/ })
    .last()
    .focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-roving-group] button[tabindex="0"]')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-roving-group] button[tabindex="0"]')).toBeFocused();
});

test('the page has one h1, and the drawer makes the rest of the page inert', async ({ page }) => {
  await page.goto('/#step=part-frame');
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
  await page.goto('/#step=intro');
  const stage = page.getByRole('region', { name: 'The stage' });
  const evidence = stage.getByRole('button', { name: 'See the evidence' });

  // The intro has no statements; step forward until the caption offers evidence.
  for (let attempt = 0; attempt < 6 && !(await evidence.isEnabled()); attempt += 1) {
    await nextButton(page).click();
  }
  await expect(evidence).toBeEnabled();
  await page.getByRole('button', { name: 'Play the journey' }).click();

  await evidence.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  // Opening the drawer paused the journey, so the play control is offered again.
  await expect(page.getByRole('button', { name: 'Play the journey' })).toBeVisible();
});

test('stepping does not move the Next button, and the layout shift of a full walk stays under 0.02', async ({
  page,
}) => {
  // A full walk of every step, with a layout-shift observer, under parallel load: allow it more time.
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#step=intro');
  await expect(page.getByRole('region', { name: 'The stage' })).toBeVisible();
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
  await page.goto('/#step=intro');
  const plate = page.getByRole('region', { name: 'The stage' });
  await expect(plate).toBeVisible();

  const bottom = await plate.evaluate((element) => element.getBoundingClientRect().bottom);
  expect(bottom).toBeLessThanOrEqual(900);
});

test('at 1280 by 720 and 1024 by 768 the journey controls are visible without scrolling', async ({
  page,
}) => {
  for (const [width, height] of [
    [1280, 720],
    [1024, 768],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/#step=part-frame');
    const next = nextButton(page);
    await expect(next).toBeVisible();
    const box = await next.boundingBox();
    expect(box?.y ?? Infinity).toBeLessThan(height - 24);
  }
});

test('the page stays within its height budget at 1440 and 390 wide', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#step=part-frame');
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
  await page.goto('/#step=part-frame');
  await expect(page.getByRole('region', { name: 'The stage' })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('the recording view hides the top bar, footer and sections below the stage', async ({
  page,
}) => {
  await page.goto('/?record=1');
  await expect(page.getByRole('region', { name: 'The stage' })).toBeVisible();

  await expect(page.getByRole('banner')).toHaveCount(0);
  await expect(page.getByRole('contentinfo')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Parts index' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'How to read this atlas' })).toHaveCount(0);
});

test('each part in the index counts the statements its evidence lists, and its knowledge bar agrees', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto('/');
  const index = page.getByRole('region', { name: 'Parts index' });
  // The part rows are the items that carry an evidence control; the open questions are not parts.
  const rows = index.locator('li:has(button[aria-label^="Open evidence for "])');
  await expect(rows.first()).toBeVisible();
  const total = await rows.count();
  expect(total).toBeGreaterThan(0);

  for (let position = 0; position < total; position += 1) {
    const row = rows.nth(position);
    const cited = Number.parseInt(
      (await row.getByText(/ cited statements?$/).textContent()) ?? '',
      10,
    );
    const probable = Number.parseInt(
      (await row.getByText(/ probable statements?$/).textContent()) ?? '',
      10,
    );
    const figure = row.getByRole('figure');
    if ((await figure.count()) > 0) {
      await expect(figure).toHaveAttribute(
        'aria-label',
        new RegExp(
          `^How much we know: ${cited} cited statements? · ${probable} probable statements?`,
        ),
      );
    }

    await row.getByRole('button', { name: /^Open evidence for / }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('article')).toHaveCount(cited + probable);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  }
});

/** The sphere's diameter in px, from its limb ring, which is drawn at the sphere's silhouette. */
async function sphereDiameter(page: Page): Promise<number> {
  return page.evaluate(() => {
    const limb = document.querySelector('svg[class*="limb"] circle');
    return limb ? Number(limb.getAttribute('r')) * 2 : 0;
  });
}

test('the sphere is at least 470 px across on every step at 1440 by 900, and the plate stays in the viewport', async ({
  page,
}) => {
  // Every step of the journey, each waiting on software WebGL and a size poll. A slow CI runner needs
  // far more than the default 30 seconds, so the walk has its own limit.
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#step=intro');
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
    await expect
      .poll(() => sphereDiameter(page), { message: `sphere on step ${index + 1}` })
      .toBeGreaterThanOrEqual(470);
    const bottom = await plate.evaluate((element) => element.getBoundingClientRect().bottom);
    expect(bottom, `plate bottom on step ${index + 1}`).toBeLessThanOrEqual(900);
  }
});

test('at 1920 by 1080 the stage grows and the sphere is at least 560 px across', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/#step=part-frame');
  await expect(page.getByRole('region', { name: 'The stage' })).toBeVisible();
  await expect.poll(() => sphereDiameter(page)).toBeGreaterThanOrEqual(560);
  const bottom = await page
    .getByRole('region', { name: 'The stage' })
    .evaluate((element) => element.getBoundingClientRect().bottom);
  expect(bottom).toBeLessThanOrEqual(1080);
});

test('the globe legend is one row of four short names, each with its full definition', async ({
  page,
}) => {
  await page.goto('/#step=part-frame');
  const legend = page.getByRole('list', { name: 'How to read the marks' });
  await expect(legend).toBeVisible();
  for (const term of ['Cited', 'Probable', 'Company site', 'Possible path']) {
    const mark = legend.getByText(term, { exact: true });
    await expect(mark).toBeVisible();
    await expect(mark).toHaveAttribute('title', /.+/);
    const described = await mark.getAttribute('aria-describedby');
    expect(described).not.toBeNull();
    await expect(page.locator(`[id="${described ?? ''}"]`)).toContainText(`${term}:`);
  }
});

test('the intro sets its one standfirst large, with the product name as the eyebrow', async ({
  page,
}) => {
  await page.goto('/#step=intro');
  const band = page.getByRole('region', { name: 'Current step' });
  const hook = band.locator('p', { hasText: /parts\. .* places we can name/ });
  await expect(hook).toBeVisible();
  const size = await hook.evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).fontSize),
  );
  expect(size).toBeGreaterThanOrEqual(28);
  expect(size).toBeLessThanOrEqual(32);
});
