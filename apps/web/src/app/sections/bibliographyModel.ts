import { isUnverifiedSnapshot, SOURCE_KIND_LABEL } from '../../data';

import type { Bundle, Source, SourceKind } from '../../contract/types';

/** The order the kinds are listed in: the first-hand sources first, then industry and the rest. */
export const SOURCE_KIND_ORDER: readonly SourceKind[] = [
  'manufacturer',
  'manufacturer_catalog',
  'retailer',
  'government',
  'government_data',
  'reportage',
  'industry_reporting',
  'industry_data',
  'trade_statistics',
  'regulatory_mirror',
  'contractor',
  'owner_statement',
  'owner_anecdote',
];

/** Entries shown per group before "Show all". */
export const BIBLIOGRAPHY_PREVIEW_COUNT = 5;
/** On a narrow screen, where every entry takes its own lines, the preview is three. */
export const BIBLIOGRAPHY_NARROW_PREVIEW_COUNT = 3;

/** One source in the bibliography, with the statements that cite it. */
export interface BibliographyEntry {
  source: Source;
  /**
   * The name the source is shown by. A title that two sources share is shown with its publisher, so
   * "Sprocket" from two sites reads as two sources: "Shop One: Sprocket" and "Shop Two: Sprocket".
   */
  title: string;
  /** The statements that cite this source, once each, in bundle order. */
  claimIds: string[];
  /** The number of statements that cite this source. */
  statements: number;
  /** True when one of the source's captures could not be re-read to confirm its quote. */
  unverified: boolean;
}

export interface BibliographyGroup {
  kind: SourceKind;
  label: string;
  entries: BibliographyEntry[];
}

/**
 * Every source in the bundle, grouped by kind in SOURCE_KIND_ORDER, with the kinds the bundle holds
 * only. Within a group, the sources most cited come first, then by title. A source no statement cites
 * is still listed, with a count of zero.
 */
export function bibliography(bundle: Bundle): BibliographyGroup[] {
  const titleCounts = new Map<string, number>();
  for (const source of bundle.sources) {
    titleCounts.set(source.title, (titleCounts.get(source.title) ?? 0) + 1);
  }
  const entries = bundle.sources.map((source): BibliographyEntry => {
    const claimIds = bundle.claims
      .filter((claim) => claim.citations.some((citation) => citation.source_id === source.id))
      .map((claim) => claim.id);
    const unverified = bundle.snapshots.some(
      (snapshot) => snapshot.source_id === source.id && isUnverifiedSnapshot(snapshot),
    );
    const shared = (titleCounts.get(source.title) ?? 0) > 1;
    const title = shared ? `${source.publisher}: ${source.title}` : source.title;
    return { source, title, claimIds, statements: claimIds.length, unverified };
  });

  return SOURCE_KIND_ORDER.flatMap((kind): BibliographyGroup[] => {
    const group = entries
      .filter((entry) => entry.source.kind === kind)
      .sort((a, b) => b.statements - a.statements || a.title.localeCompare(b.title));
    if (group.length === 0) {
      return [];
    }
    return [{ kind, label: SOURCE_KIND_LABEL[kind], entries: group }];
  });
}
