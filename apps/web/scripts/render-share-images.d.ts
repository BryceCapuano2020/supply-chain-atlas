// Types for the share-image templates in render-share-images.js. The browser part is checked by the e2e and deploy smoke tests.
import type { CatalogEntry } from '../src/contract/schema';

export function itemHtml(entry: CatalogEntry, drawing: string): string;
export function catalogHtml(entries: readonly CatalogEntry[]): string;
/** The app's sanitiser, compiled to a script that sets `window.scvSanitizer`. */
export function sanitizerScript(): string;
export function renderShareImages(options: {
  outDir: string;
  entries: readonly CatalogEntry[];
  log?: (line: string) => void;
  concurrency?: number;
}): Promise<string[]>;
