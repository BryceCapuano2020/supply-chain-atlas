import { expect, test } from '@playwright/test';

test('without WebGL the places are listed in place of the globe, and the page still works', async ({
  browser,
}) => {
  const context = await browser.newContext();
  // No WebGL context of any kind: the globe cannot be drawn, so the page must fall back to the list.
  await context.addInitScript(() => {
    // The original is captured to delegate to it. It is only ever called, never detached from its object.
    // eslint-disable-next-line @typescript-eslint/unbound-method -- capturing the native method to call it
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      kind: string,
      ...rest: unknown[]
    ) {
      if (kind === 'webgl' || kind === 'webgl2' || kind === 'experimental-webgl') {
        return null;
      }
      return (original as (...args: unknown[]) => RenderingContext | null).call(
        this,
        kind,
        ...rest,
      );
    } as unknown as typeof original;
  });
  const page = await context.newPage();
  await page.goto('/#step=part-frame');

  const list = page.getByRole('region', { name: 'Places and routes on the globe' });
  await expect(list).toBeVisible();
  await expect(list.getByRole('listitem').first()).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await context.close();
});
