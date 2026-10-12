import {
  brandsNamedFor,
  chainClaimIds,
  chainTree,
  countTierIds,
  coverageFor,
  headlineClaim,
  indexBundle,
  openQuestionsFor,
  type ResearchCoverage,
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
  /** Company-level support stays visible beside a named manufacturer. */
  makerContext?: boolean;
  /** Brands named on the part's listing when no maker is named: a brand is not a maker. Empty otherwise. */
  brands: string[];
  /** Statements behind the part's supply chain, by tier. */
  counts: TierCounts;
  /** Open questions filed under the part. */
  open: number;
  claimIds: string[];
  factory: ResearchCoverage['factory'];
  materials: ResearchCoverage['materials'];
  /** The text a search matches: the label, the listed value and the maker names. */
  search: string;
}

export type PartFilter = 'all' | 'examined' | 'factory';

export const PART_FILTERS: readonly { id: PartFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'examined', label: 'Examined in depth' },
  { id: 'factory', label: 'Factory unconfirmed' },
];

/** Filters that would produce identical rows are omitted from the current study's Refine controls. */
export function partFiltersForRows(rows: readonly PartRow[]): (typeof PART_FILTERS)[number][] {
  const signatures = new Set<string>();
  return PART_FILTERS.filter((option) => {
    const matching = rows.filter((row) => {
      if (option.id === 'examined') return row.hero;
      if (option.id === 'factory') return row.factory === 'Unconfirmed';
      return true;
    });
    if (option.id === 'all') {
      signatures.add(rows.map((row) => row.id).join('|'));
      return true;
    }
    const signature = matching.map((row) => row.id).join('|');
    if (signature === '' || signatures.has(signature)) return false;
    signatures.add(signature);
    return true;
  });
}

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
      const makerContext = (tree?.children ?? [])
        .filter((child) => child.kind === 'maker')
        .some((child) =>
          (child.viaEdge?.claim_ids ?? []).some(
            (id) => index.claims.get(id)?.scope === 'company_context',
          ),
        );
      const brands =
        makers.length > 0
          ? []
          : brandsNamedFor(bundle, node.id).map((item) => brandShortName(item.label));
      const claimIds = chainClaimIds(bundle, node.id);
      const { factory, materials } = coverageFor(bundle, node.id);
      return {
        id: node.id,
        number: position + 1,
        label: node.label,
        hero: bundle.hero_node_ids.includes(node.id),
        listedAs: headline?.value ?? null,
        makers,
        makerContext,
        brands,
        counts: countTierIds(claimIds, index.claims),
        open: openQuestionsFor(bundle, node.id).length,
        claimIds,
        factory,
        materials,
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
 * maker, as "{Brand} (brand named on the listing)"; otherwise "Manufacturer not recorded". `named` is false only
 * for the last case.
 */
export function makerCell(row: Pick<PartRow, 'makers' | 'brands' | 'makerContext'>): {
  text: string;
  named: boolean;
} {
  if (row.makers.length > 0) {
    return {
      text: `${listNames(row.makers)}${row.makerContext ? ' (maker of this part unconfirmed)' : ''}`,
      named: true,
    };
  }
  if (row.brands.length > 0) {
    const noun = row.brands.length === 1 ? 'brand' : 'brands';
    return { text: `${listNames(row.brands)} (${noun} named on the listing)`, named: true };
  }
  return { text: 'Manufacturer not recorded', named: false };
}

/** The rows the filter and the search keep. The search is case-blind and every word must match. */
export function filterParts(
  rows: readonly PartRow[],
  query: string,
  filter: PartFilter,
): PartRow[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    if (filter === 'examined' && !row.hero) return false;
    if (filter === 'factory' && row.factory !== 'Unconfirmed') return false;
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
