import { expect, type Page } from '@playwright/test';

import { FIXTURE_ITEMS } from './items';

import type { CatalogEntry } from '../src/contract/schema';
import type { Bundle } from '../src/contract/types';

const COUNTER = /^\d{2} \/ \d{2}$/;

/** The id of the first item in the catalog the site serves, the one the page specs open. */
export async function firstItemId(page: Page): Promise<string> {
  const response = await page.request.get('products/catalog.json');
  if (!response.ok()) {
    throw new Error(`products/catalog.json returned ${response.status()}`);
  }
  const entries = (await response.json()) as { id: string; number: number }[];
  const [first] = [...entries].sort((a, b) => a.number - b.number);
  if (first === undefined) {
    throw new Error('products/catalog.json lists no items');
  }
  return first.id;
}

/** Opens an item's page. `suffix` is appended to its address: a hash such as `#step=intro`, or a query. */
export async function gotoItem(page: Page, suffix = '', id?: string): Promise<void> {
  const item = id ?? (await firstItemId(page));
  await page.goto(`items/${item}/${suffix}`);
}

/**
 * An item's bundle, as the page reads it. A fictional item comes from its fixture; the real item is read from the
 * site, so a test never names an item's content.
 */
export async function bundleOf(page: Page, id: string): Promise<Bundle> {
  const fixture = FIXTURE_ITEMS.find((item) => item.id === id);
  if (fixture !== undefined) {
    return fixture.bundle;
  }
  const response = await page.request.get(`products/${id}/bundle.json`);
  if (!response.ok()) {
    throw new Error(`products/${id}/bundle.json returned ${response.status()}`);
  }
  return (await response.json()) as Bundle;
}

/** The hash of the first traced part's "who makes it" step, from the item's own bundle. */
export async function firstPartHash(page: Page): Promise<string> {
  const [first] = tracedParts(await bundleOf(page, await firstItemId(page)));
  if (first === undefined) {
    throw new Error('the item traces no part');
  }
  return `#step=part-${first.nodeId}`;
}

/** The traced parts of an item, in journey order: the hero nodes, each with its label. */
export function tracedParts(bundle: Bundle): { nodeId: string; label: string }[] {
  const labels = new Map(bundle.nodes.map((node) => [node.id, node.label]));
  return [...new Set(bundle.hero_node_ids)].map((nodeId) => ({
    nodeId,
    label: labels.get(nodeId) ?? nodeId,
  }));
}

/** One step of the journey as the stepper walks it: its id, and the figure it shows. */
export interface WalkedStep {
  id: string;
  figure: string | null;
}

/**
 * Walks an item's journey with its Next control, one step at a time, and reads each step's id from the hash and
 * its figure from the stage. The steps are the journey's own, so a test takes its steps from here and never from
 * a list of names.
 */
export async function walkSteps(page: Page, id: string): Promise<WalkedStep[]> {
  await page.goto(`items/${id}/#step=intro`);
  const stage = page.getByRole('region', { name: 'The stage' });
  await expect(stage).toBeVisible();
  const counter = await page
    .getByRole('region', { name: 'Current step' })
    .getByText(COUNTER)
    .textContent();
  const total = Number((counter ?? '').split('/')[1]?.trim());
  const pad = (value: number) => String(value).padStart(2, '0');
  const steps: WalkedStep[] = [];
  for (let index = 0; index < total; index += 1) {
    if (index > 0) {
      await page.getByRole('button', { name: 'Next step', exact: true }).click();
    }
    await expect(page.getByRole('region', { name: 'Current step' }).getByText(COUNTER)).toHaveText(
      `${pad(index + 1)} / ${pad(total)}`,
    );
    const id = new URL(page.url()).hash.replace(/^#step=/, '');
    const figure = await stage.locator('figure[data-figure]').first().getAttribute('data-figure');
    steps.push({ id, figure });
  }
  return steps;
}

/** The first walked step whose id starts with `prefix` and whose figure is `figure`, as a hash, or null. */
export function stepHashFor(
  steps: readonly WalkedStep[],
  prefix: 'part-' | 'materials-' | 'intro' | 'explode' | 'overview',
  figure: string,
): string | null {
  const step = steps.find((item) => item.id.startsWith(prefix) && item.figure === figure);
  return step === undefined ? null : `#step=${step.id}`;
}

/**
 * The stepper's geometry: its row is as wide as its box, the last segment ends inside the stage, and every
 * segment's name is whole (not clipped by its box). A name that wraps is whole; one that is cut is not.
 */
export async function stepperFit(page: Page) {
  return page.evaluate(() => {
    const row = document.querySelector<HTMLElement>('ol[aria-label="Steps"]');
    const stage = document.querySelector<HTMLElement>('section[aria-label="The stage"]');
    if (!row || !stage) {
      throw new Error('the stepper and the stage are on the page');
    }
    const segments = [...row.querySelectorAll<HTMLElement>(':scope > li')];
    const names = segments.map((segment) => segment.querySelector<HTMLElement>(':scope > button'));
    const clipped = names
      .filter((name): name is HTMLElement => name !== null)
      .filter(
        (name) =>
          name.scrollWidth > name.clientWidth + 1 || name.scrollHeight > name.clientHeight + 1,
      )
      .map((name) => name.textContent);
    const last = segments[segments.length - 1]?.getBoundingClientRect().right ?? Infinity;
    return {
      scrollWidth: row.scrollWidth,
      clientWidth: row.clientWidth,
      lastRight: last,
      stageRight: stage.getBoundingClientRect().right,
      segments: segments.length,
      names: names.length,
      clipped,
    };
  });
}

/** The catalog entries the site serves, for a test that checks the listing against the item. */
export async function catalogEntries(page: Page): Promise<CatalogEntry[]> {
  const response = await page.request.get('products/catalog.json');
  return (await response.json()) as CatalogEntry[];
}
