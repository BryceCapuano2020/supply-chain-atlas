import { catalogNumberLabel } from '../data';

import type { CatalogEntry } from '../contract/schema';

/**
 * The catalog's view of an entry. Schema 2.0 entries have no number, category, summary or revision
 * date, so each has a fallback here. Numbered entries come first, in catalog-number order.
 */
export function publishedEntries(entries: readonly CatalogEntry[]): CatalogEntry[] {
  const rank = (entry: CatalogEntry) => entry.number ?? Number.MAX_SAFE_INTEGER;
  return [...entries].sort((a, b) => rank(a) - rank(b));
}

/** The three-digit number a row prints, for example `001`, or null for an entry without one. */
export function numberPlate(entry: CatalogEntry): string | null {
  return entry.number === undefined ? null : String(entry.number).padStart(3, '0');
}

/** "Field note 001", the label the breadcrumb and the page title use, or null without a number. */
export function fieldNote(entry: CatalogEntry): string | null {
  return entry.number === undefined ? null : catalogNumberLabel(entry.number);
}

export function summaryOf(entry: CatalogEntry): string {
  return entry.summary ?? entry.subtitle;
}

export function revisedOf(entry: CatalogEntry): string {
  return entry.revised_at ?? entry.researched_at;
}
