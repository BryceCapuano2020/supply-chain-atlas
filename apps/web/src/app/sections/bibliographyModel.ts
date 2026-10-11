import { isUnverifiedSnapshot } from '../../data';

import type { Bundle, Source } from '../../contract/types';

export type SourceRole =
  'product_specs' | 'company_records' | 'general_research' | 'owner_accounts';

export const SOURCE_ROLE_ORDER: readonly SourceRole[] = [
  'product_specs',
  'company_records',
  'general_research',
  'owner_accounts',
];

export const SOURCE_ROLE_LABEL: Record<SourceRole, string> = {
  product_specs: 'Product specifications',
  company_records: 'Company records',
  general_research: 'General research',
  owner_accounts: 'Owner accounts',
};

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
  /** False when the group's checked date already identifies this entry's date. */
  showCheckedDate: boolean;
}

export interface BibliographyGroup {
  role: SourceRole;
  label: string;
  entries: BibliographyEntry[];
  checkedDate: string | null;
  checkedDateCoverage: 'all' | 'most' | null;
}

/**
 * Every source in the bundle, grouped by kind in SOURCE_KIND_ORDER, with the kinds the bundle holds
 * only. Within a group, the sources most cited come first, then by title. A source no statement cites
 * is omitted: the bibliography contains only sources used by a statement.
 */
export function bibliography(bundle: Bundle): BibliographyGroup[] {
  const usedSourceIds = new Set(
    bundle.claims.flatMap((claim) => claim.citations.map((citation) => citation.source_id)),
  );
  const usedSources = bundle.sources.filter((source) => usedSourceIds.has(source.id));
  const titleCounts = new Map<string, number>();
  for (const source of usedSources) {
    titleCounts.set(source.title, (titleCounts.get(source.title) ?? 0) + 1);
  }
  const roleOf = (source: Source): SourceRole => {
    const scopes = bundle.claims
      .filter((claim) => claim.citations.some((citation) => citation.source_id === source.id))
      .map((claim) => claim.scope);
    if (source.kind === 'owner_statement' || source.kind === 'owner_anecdote')
      return 'owner_accounts';
    if (scopes.includes('published_build')) return 'product_specs';
    if (scopes.includes('company_context')) return 'company_records';
    return 'general_research';
  };
  const entries = usedSources
    .map((source): BibliographyEntry => {
      const claimIds = bundle.claims
        .filter((claim) => claim.citations.some((citation) => citation.source_id === source.id))
        .map((claim) => claim.id);
      const unverified = bundle.snapshots.some(
        (snapshot) => snapshot.source_id === source.id && isUnverifiedSnapshot(snapshot),
      );
      const shared = (titleCounts.get(source.title) ?? 0) > 1;
      const title = shared ? `${source.publisher}: ${source.title}` : source.title;
      return {
        source,
        title,
        claimIds,
        statements: claimIds.length,
        unverified,
        showCheckedDate: true,
      };
    })
    .filter((entry) => entry.statements > 0);

  return SOURCE_ROLE_ORDER.flatMap((role): BibliographyGroup[] => {
    const group = entries
      .filter((entry) => roleOf(entry.source) === role)
      .sort((a, b) => b.statements - a.statements || a.title.localeCompare(b.title));
    if (group.length === 0) {
      return [];
    }
    const dateCounts = new Map<string, number>();
    for (const entry of group) {
      const day = entry.source.retrieved_at.slice(0, 10);
      dateCounts.set(day, (dateCounts.get(day) ?? 0) + 1);
    }
    const checkedDate = [...dateCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    const showGroupDate = checkedDate !== null && (dateCounts.get(checkedDate) ?? 0) > 1;
    const entriesWithDates = group.map((entry) => ({
      ...entry,
      showCheckedDate: !showGroupDate || entry.source.retrieved_at.slice(0, 10) !== checkedDate,
    }));
    const exceptions = entriesWithDates.filter((entry) => entry.showCheckedDate).length;
    return [
      {
        role,
        label: SOURCE_ROLE_LABEL[role],
        entries: entriesWithDates,
        checkedDate: showGroupDate ? checkedDate : null,
        checkedDateCoverage: !showGroupDate ? null : exceptions === 0 ? 'all' : 'most',
      },
    ];
  });
}
