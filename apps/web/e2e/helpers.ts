import { expect, type Page } from '@playwright/test';

import { unknownPlateFor } from '../src/features/journey/figure';

import { FIXTURE_ITEMS } from './items';

import type { CatalogEntry } from '../src/contract/schema';
import type { Bundle } from '../src/contract/types';

/** The current reader destination, or the disabled terminal control. */
export function nextReaderButton(page: Page) {
  return page.getByRole('button', { name: /^Next(?::| finding$)/ });
}

export function previousReaderButton(page: Page) {
  return page.getByRole('button', { name: /^Previous(?::| finding$)/ });
}

export async function currentStepId(page: Page): Promise<string> {
  const href = await page.evaluate(() => window.location.href);
  return new URL(href).hash.replace(/^#step=/, '');
}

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

/** The answer-first copy shown for a step whose supporting object locator is unknown. */
export async function unknownStatementForStep(
  page: Page,
  itemId: string,
  stepId: string,
): Promise<string> {
  const bundle = await bundleOf(page, itemId);
  const match = /^(intro|explode|overview|part|materials)(?:-(.*))?$/.exec(stepId);
  if (match === null) throw new Error(`unrecognized reader step id: ${stepId}`);
  const kind = match[1];
  const node = match[2] ?? '';
  if (kind === undefined) throw new Error(`unrecognized reader step id: ${stepId}`);
  const nodeId = kind === 'part' || kind === 'materials' ? node : null;
  return unknownPlateFor(bundle, { kind, nodeId }).statement;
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

/** One reader destination: its stable hash id and the figure it shows. */
export interface WalkedStep {
  id: string;
  figure: string | null;
}

/**
 * Walks the reader's available findings, one deliberate click at a time, and reads each stable step id from the
 * hash and figure from the stage. The reader sequence is the journey's own; no count or mandatory orientation
 * stops are baked into the test.
 */
export async function walkSteps(page: Page, id: string): Promise<WalkedStep[]> {
  await page.goto(`items/${id}/#step=intro`);
  const stage = page.getByRole('region', { name: 'The stage' });
  await expect(stage).toBeVisible();
  const steps: WalkedStep[] = [];
  for (let index = 0; index < 100; index += 1) {
    const id = await currentStepId(page);
    const figure = await stage.locator('figure[data-figure]').first().getAttribute('data-figure');
    steps.push({ id, figure });
    const next = nextReaderButton(page);
    if (!(await next.isEnabled())) return steps;
    await next.click();
    await expect.poll(() => currentStepId(page)).not.toBe(id);
  }
  throw new Error('the reader sequence ends before 100 findings');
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
 * The compact reader controls stay inside the stage at supported widths, with usable touch targets.
 */
export async function readerControlsFit(page: Page) {
  return page.evaluate(() => {
    const controls = document.querySelector<HTMLElement>('#journey-controls');
    const stage = document.querySelector<HTMLElement>('section[aria-label="The stage"]');
    if (!controls || !stage) {
      throw new Error('the reader controls and the stage are on the page');
    }
    const bounds = stage.getBoundingClientRect();
    const targets = [...controls.querySelectorAll<HTMLElement>('button, select')];
    const outside = targets
      .filter((target) => {
        const rect = target.getBoundingClientRect();
        return rect.left < bounds.left - 1 || rect.right > bounds.right + 1;
      })
      .map((target) =>
        target.textContent.length > 0
          ? target.textContent
          : (target.getAttribute('aria-label') ?? 'unnamed'),
      );
    const shortTargets = targets
      .filter((target) => target.getBoundingClientRect().height < 44)
      .map((target) =>
        target.textContent.length > 0
          ? target.textContent
          : (target.getAttribute('aria-label') ?? 'unnamed'),
      );
    return {
      scrollWidth: controls.scrollWidth,
      clientWidth: controls.clientWidth,
      outside,
      shortTargets,
      targets: targets.length,
    };
  });
}

/** The catalog entries the site serves, for a test that checks the listing against the item. */
export async function catalogEntries(page: Page): Promise<CatalogEntry[]> {
  const response = await page.request.get('products/catalog.json');
  return (await response.json()) as CatalogEntry[];
}
