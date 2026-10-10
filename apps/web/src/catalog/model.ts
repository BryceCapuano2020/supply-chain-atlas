import { publishedItems } from '../../scripts/site-pages.js';
import { catalogNumberLabel } from '../data';

import type { CatalogEntry } from '../contract/schema';

/** The name a study without a category is grouped under. */
export const UNCATEGORISED = 'Other studies';
/** A group shows this many studies until its "Show all" control is used. */
export const GROUP_PREVIEW = 6;
/** The controls appear only when they help: categories from two, search and sort from six studies. */
export const MIN_CATEGORIES_FOR_CHIPS = 2;
export const MIN_STUDIES_FOR_SEARCH = 6;
/** A list shorter than this shows its studies as large featured plates, not in a grid. */
export const MIN_STUDIES_FOR_GRID = 3;
/** The illustration's box when the catalog does not give one: a 7 by 4 frame. */
const FALLBACK_VIEW_BOX: readonly [number, number] = [1400, 800];

/**
 * The catalog's order, the same as scripts/sync_products.py: by catalog number, then by id. Shared with the
 * builder, so the front page and the pre-generated page list the studies in one order.
 */
export function publishedEntries(entries: readonly CatalogEntry[]): CatalogEntry[] {
  return publishedItems(entries);
}

/** The three-digit number a plate prints, for example `001`, or null for a study without one. */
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

/**
 * The illustration's view box, width then height, as the catalog gives it. A catalog entry without one (an
 * older build) gets a 7 by 4 box, so the space for the drawing is reserved before the image loads.
 */
export function viewBoxOf(entry: CatalogEntry): readonly [number, number] {
  return entry.illustration_view_box ?? FALLBACK_VIEW_BOX;
}

export interface CategoryCount {
  name: string;
  count: number;
}

/** Each category with its number of studies, by name. Studies without a category count as UNCATEGORISED. */
export function categoryCounts(entries: readonly CatalogEntry[]): CategoryCount[] {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    const name = entry.category ?? UNCATEGORISED;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

export type CatalogSort = 'number' | 'revised';

/** The filters and the order of the list. They live in the address: ?category=, ?q= and ?sort=. */
export interface CatalogQuery {
  category: string | null;
  text: string;
  sort: CatalogSort;
}

/** Reads the query from an address. A category that the catalog does not have is ignored. */
export function readQuery(search: string, categories: readonly string[]): CatalogQuery {
  const params = new URLSearchParams(search);
  const category = params.get('category');
  const sort = params.get('sort') === 'revised' ? 'revised' : 'number';
  return {
    category: category !== null && categories.includes(category) ? category : null,
    text: (params.get('q') ?? '').slice(0, 200),
    sort,
  };
}

/**
 * The address for a query. Parameters the catalog does not own are kept, and a default value is left out.
 */
export function queryHref(path: string, search: string, query: CatalogQuery): string {
  const params = new URLSearchParams(search);
  params.delete('category');
  params.delete('q');
  params.delete('sort');
  if (query.category !== null) {
    params.set('category', query.category);
  }
  if (query.text.trim() !== '') {
    params.set('q', query.text);
  }
  if (query.sort === 'revised') {
    params.set('sort', 'revised');
  }
  const text = params.toString();
  return text === '' ? path : `${path}?${text}`;
}

/** The studies a query shows, in its order. The words of a search must all appear in one study's text. */
export function filterEntries(
  entries: readonly CatalogEntry[],
  query: CatalogQuery,
): CatalogEntry[] {
  let list = publishedEntries(entries);
  if (query.category !== null) {
    list = list.filter((entry) => (entry.category ?? UNCATEGORISED) === query.category);
  }
  const words = query.text
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word !== '');
  if (words.length > 0) {
    list = list.filter((entry) => {
      const text = [entry.title, entry.category ?? '', summaryOf(entry), ...entry.hero_labels]
        .join(' ')
        .toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }
  if (query.sort === 'revised') {
    // The newest revision first; a tie keeps the number order, which the sort is stable for.
    list = [...list].sort((a, b) =>
      revisedOf(a) < revisedOf(b) ? 1 : revisedOf(a) > revisedOf(b) ? -1 : 0,
    );
  }
  return list;
}

export interface StudyGroup {
  name: string;
  entries: CatalogEntry[];
}

/** The studies grouped by category, each group in the order the studies came in. */
export function groupEntries(entries: readonly CatalogEntry[]): StudyGroup[] {
  const groups = new Map<string, CatalogEntry[]>();
  for (const entry of entries) {
    const name = entry.category ?? UNCATEGORISED;
    const group = groups.get(name);
    if (group === undefined) {
      groups.set(name, [entry]);
    } else {
      group.push(entry);
    }
  }
  return [...groups.entries()].map(([name, list]) => ({ name, entries: list }));
}
