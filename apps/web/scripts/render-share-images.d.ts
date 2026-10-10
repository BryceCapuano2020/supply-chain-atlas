// Types for the pure share-image templates in render-share-images.js (the browser part is not tested).
import type { CatalogEntry } from '../src/contract/schema';

export function itemHtml(entry: CatalogEntry, drawing: string): string;
export function catalogHtml(entries: readonly CatalogEntry[]): string;
export function renderShareImages(options: {
  outDir: string;
  entries: readonly CatalogEntry[];
  log?: (line: string) => void;
}): Promise<string[]>;
