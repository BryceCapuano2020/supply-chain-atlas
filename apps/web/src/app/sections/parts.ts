import {
  brandsNamedFor,
  chainClaimIds,
  chainTree,
  countTierIds,
  gapsForNode,
  headlineClaim,
  indexBundle,
  type TierCounts,
} from '../../data';

import type { Bundle } from '../../contract/types';

/** One part in the parts table: a component of the bundle, with what the table shows of it. */
export interface PartRow {
  id: string;
  /** The position of the part among the bundle's components, from 1. */
  number: number;
  label: string;
  hero: boolean;
  /** The headline value the listing gives, or null when no statement names one. */
  listedAs: string | null;
  /** Makers upstream of the part, by label, in chain order. Empty when none is named. */
  makers: string[];
  /** Brands named on the part's listing when no maker is named: a brand is not a maker. Empty otherwise. */
  brands: string[];
  /** Statements behind the part's supply chain, by tier. */
  counts: TierCounts;
  /** Open questions filed under the part. */
  open: number;
  claimIds: string[];
  /** The text a search matches: the label, the listed value and the maker names. */
  search: string;
}

export type PartFilter = 'all' | 'cited' | 'probable';

export const PART_FILTERS: readonly { id: PartFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'cited', label: 'Cited only' },
  { id: 'probable', label: 'Has probable' },
];

export type PartSortKey = 'number' | 'label' | 'open';

export interface PartSort {
  key: PartSortKey;
  direction: 'ascending' | 'descending';
}

/** The order the table opens in: by number, as the bundle lists the parts. */
export const DEFAULT_PART_SORT: PartSort = { key: 'number', direction: 'ascending' };

/** The parts of a bundle, in bundle order: every component node. */
export function partRows(bundle: Bundle): PartRow[] {
  const index = indexBundle(bundle);
  return bundle.nodes
    .filter((node) => node.kind === 'component')
    .map((node, position) => {
      const headline = headlineClaim(node, index.claims);
      const tree = chainTree(bundle, node.id);
      const makers = (tree?.children ?? [])
        .filter((child) => child.kind === 'maker')
        .map((child) => child.node.label);
      const brands =
        makers.length > 0
          ? []
          : brandsNamedFor(bundle, node.id).map((item) => brandShortName(item.label));
      const claimIds = chainClaimIds(bundle, node.id);
      return {
        id: node.id,
        number: position + 1,
        label: node.label,
        hero: bundle.hero_node_ids.includes(node.id),
        listedAs: headline?.value ?? null,
        makers,
        brands,
        counts: countTierIds(claimIds, index.claims),
        open: gapsForNode(bundle, node.id).length,
        claimIds,
        search: [node.label, headline?.value ?? '', ...makers, ...brands].join(' ').toLowerCase(),
      };
    });
}

/** A name without its bracketed note: a brand reads as its short name, with no nested brackets. */
export function brandShortName(label: string): string {
  return label.replace(/\s*\([^()]*\)\s*$/, '');
}

/** Names in a list, as "A", "A and B", or "A, B and C". */
function listNames(names: readonly string[]): string {
  if (names.length <= 1) {
    return names[0] ?? '';
  }
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * The Maker cell of a part: the makers named upstream; otherwise the brand named on its listing, which is not a
 * maker, as "{Brand} (brand named on the listing)"; otherwise "not named in any source". `named` is false only
 * for the last case.
 */
export function makerCell(row: Pick<PartRow, 'makers' | 'brands'>): {
  text: string;
  named: boolean;
} {
  if (row.makers.length > 0) {
    return { text: listNames(row.makers), named: true };
  }
  if (row.brands.length > 0) {
    const noun = row.brands.length === 1 ? 'brand' : 'brands';
    return { text: `${listNames(row.brands)} (${noun} named on the listing)`, named: true };
  }
  return { text: 'not named in any source', named: false };
}

/** The rows the filter and the search keep. The search is case-blind and every word must match. */
export function filterParts(
  rows: readonly PartRow[],
  query: string,
  filter: PartFilter,
): PartRow[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    if (filter === 'cited' && !(row.counts.cited > 0 && row.counts.probable === 0)) {
      return false;
    }
    if (filter === 'probable' && row.counts.probable === 0) {
      return false;
    }
    return words.every((word) => row.search.includes(word));
  });
}

/** The rows in the order of the sort. Ties keep the part number order, so a sort is stable. */
export function sortParts(rows: readonly PartRow[], sort: PartSort): PartRow[] {
  const sign = sort.direction === 'ascending' ? 1 : -1;
  const compare = (a: PartRow, b: PartRow): number => {
    switch (sort.key) {
      case 'number':
        return a.number - b.number;
      case 'label':
        return a.label.localeCompare(b.label);
      case 'open':
        return a.open - b.open;
    }
  };
  return [...rows].sort((a, b) => sign * compare(a, b) || a.number - b.number);
}

/**
 * The sort after a click on a column. A click on the active column flips its direction. A new column
 * starts ascending, except open questions, which start with the most first.
 */
export function nextPartSort(current: PartSort, key: PartSortKey): PartSort {
  if (current.key === key) {
    return {
      key,
      direction: current.direction === 'ascending' ? 'descending' : 'ascending',
    };
  }
  return { key, direction: key === 'open' ? 'descending' : 'ascending' };
}
