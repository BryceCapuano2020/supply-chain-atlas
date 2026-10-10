import type { Page } from '@playwright/test';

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

/** Opens the first item's page. `suffix` is appended to its address: a hash such as `#step=intro`, or a query. */
export async function gotoItem(page: Page, suffix = ''): Promise<void> {
  const id = await firstItemId(page);
  await page.goto(`items/${id}/${suffix}`);
}
