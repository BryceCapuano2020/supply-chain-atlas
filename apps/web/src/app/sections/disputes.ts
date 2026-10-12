import { indexBundle } from '../../data';

import type { Bundle, Claim } from '../../contract/types';

/** The most source columns the matrix shows. A source beyond them stays in its row's overflow list. */
export const MAX_DISPUTE_COLUMNS = 5;

const NUMBER_WORDS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
];

/** One statement in a dispute: the claim, the source it cites first, and the value it gives. */
export interface DisputeCell {
  claim: Claim;
  /** The first cited source, or null when the claim cites nothing. */
  sourceId: string | null;
  /** That source's publisher, shortened, or null when the claim cites nothing. */
  publisher: string | null;
  /** That source's document title, or null when the claim cites nothing. */
  document: string | null;
  value: string;
}

/** A source named as a matrix column: its publisher, and the title of the document. */
export interface DisputeColumn {
  sourceId: string;
  publisher: string;
  document: string;
}

/**
 * One part and one predicate on which two or more sources disagree. Mirrored pairs and chains of
 * conflicts are one row, because a row is a connected group of claims about one part.
 */
export interface DisputeRow {
  key: string;
  subjectId: string;
  /** The part's label, from the bundle. */
  label: string;
  predicate: string;
  /** Every statement in the row, in bundle order. */
  cells: DisputeCell[];
  /** Statements whose source is not one of the matrix columns. Empty when every source fits. */
  overflow: DisputeCell[];
  /** Distinct sources in the row (a claim that cites nothing counts as its own listing). */
  listings: number;
  /** Distinct values in the row, compared without case or outer spaces. */
  values: number;
  /** The status in words, for example "Three listings, two values". */
  status: string;
  /** Scope group shown by this row. Variant/context rows retain the current build as a comparator when available. */
  comparison: 'same-build' | 'other-build' | 'context';
}

export interface DisputeMatrix {
  columns: DisputeColumn[];
  /** The widest disputes first: most listings, then by part label and predicate. */
  rows: DisputeRow[];
}

/** Applicability label for a row, including whether the published-build value is present as a comparator. */
export function disputeScopeLabel(row: Pick<DisputeRow, 'cells' | 'comparison'>): string {
  const hasBuildValue = row.cells.some(
    (cell) => cell.claim.scope === 'published_build' || cell.claim.scope === 'owner_unit',
  );
  if (row.comparison === 'same-build') return 'Published-build values';
  if (row.comparison === 'other-build') {
    return hasBuildValue
      ? 'Other-unit values, compared with the published build'
      : 'Other-unit values';
  }
  return hasBuildValue
    ? 'Company or industry context, compared with the published build'
    : 'Company or industry context';
}

/** A count in words up to twelve, then in digits. */
export function countWord(count: number): string {
  return NUMBER_WORDS[count] ?? String(count);
}

/** The status of a listing comparison in words: "Three listings, two values". */
export function statusSentence(listings: number, values: number): string {
  const first = countWord(listings);
  const listingWord = listings === 1 ? 'listing' : 'listings';
  const valueWord = values === 1 ? 'value' : 'values';
  return `${first.charAt(0).toUpperCase()}${first.slice(1)} ${listingWord}, ${countWord(values)} ${valueWord}`;
}

/** Compare presentation variants without erasing meaningful punctuation such as a model hyphen. */
function normalizedValue(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * The connected groups of claims that conflict (`conflicts_with`), each claim once. A pair that
 * names each other is one group, and so is a chain (A with B, B with C). Only conflicts between two
 * claims in the bundle count, and a claim that lists itself is ignored. Groups keep bundle order.
 */
export function conflictComponents(bundle: Bundle): string[][] {
  const known = new Set(bundle.claims.map((claim) => claim.id));
  const parent = new Map<string, string>();
  const find = (id: string): string => {
    let root = id;
    while ((parent.get(root) ?? root) !== root) {
      root = parent.get(root) ?? root;
    }
    parent.set(id, root);
    return root;
  };
  const link = (a: string, b: string): void => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) {
      parent.set(rootB, rootA);
    }
  };

  const linked = new Set<string>();
  for (const claim of bundle.claims) {
    for (const otherId of claim.conflicts_with) {
      if (otherId === claim.id || !known.has(otherId)) {
        continue;
      }
      linked.add(claim.id);
      linked.add(otherId);
      link(claim.id, otherId);
    }
  }

  const groups = new Map<string, string[]>();
  for (const claim of bundle.claims) {
    if (!linked.has(claim.id)) {
      continue;
    }
    const root = find(claim.id);
    groups.set(root, [...(groups.get(root) ?? []), claim.id]);
  }
  return [...groups.values()];
}

function sourceOf(claim: Claim): string | null {
  return claim.citations[0]?.source_id ?? null;
}

/** The publisher without its parenthetical note: a publisher with a note after a space and an open bracket is named by its first part. */
function shortPublisher(publisher: string): string {
  const head = publisher.split(' (')[0]?.trim() ?? '';
  return head === '' ? publisher : head;
}

/**
 * The disputes of a bundle, as matrix rows and columns. Each component of conflicting claims is
 * split by subject and predicate, and the parts of one key are merged, so each part and predicate
 * has one row. Columns are the distinct sources of the widest disputes, first seen first, at most
 * MAX_DISPUTE_COLUMNS of them.
 */
export function disputeMatrix(bundle: Bundle): DisputeMatrix {
  const index = indexBundle(bundle);
  const claimsById = index.claims;
  const byKey = new Map<
    string,
    {
      subjectId: string;
      label: string | undefined;
      predicate: string;
      ids: string[];
      comparison: DisputeRow['comparison'];
    }
  >();

  const add = (
    baseKey: string,
    subjectId: string,
    label: string | undefined,
    predicate: string,
    comparison: DisputeRow['comparison'],
    claims: readonly Claim[],
  ): void => {
    if (claims.length === 0) return;
    const key = `${baseKey}\u0000${comparison}`;
    const entry: {
      subjectId: string;
      label: string | undefined;
      predicate: string;
      ids: string[];
      comparison: DisputeRow['comparison'];
    } = byKey.get(key) ?? { subjectId, label, predicate, ids: [], comparison };
    for (const claim of claims) {
      if (!entry.ids.includes(claim.id)) entry.ids.push(claim.id);
    }
    byKey.set(key, entry);
  };

  const addScopedRows = (
    baseKey: string,
    subjectId: string,
    label: string | undefined,
    predicate: string,
    members: readonly Claim[],
  ): void => {
    const direct = members.filter(
      (claim) => claim.scope === 'published_build' || claim.scope === 'owner_unit',
    );
    // A single current-build value is a baseline, not a disagreement by itself.
    const directValues = new Set(direct.map((claim) => normalizedValue(claim.value)));
    if (directValues.size > 1) {
      add(baseKey, subjectId, label, predicate, 'same-build', direct);
    }
    for (const comparison of ['other-build', 'context'] as const) {
      const scoped = members.filter((claim) =>
        comparison === 'other-build'
          ? claim.scope === 'other_units'
          : claim.scope === 'company_context' || claim.scope === 'industry_context',
      );
      if (scoped.length === 0) continue;
      // Keep the listed build beside a variant/context value so the latter has a clear comparator,
      // while preserving the direct-only row separately when it contains a real disagreement.
      add(baseKey, subjectId, label, predicate, comparison, [...direct, ...scoped]);
    }
  };

  for (const component of conflictComponents(bundle)) {
    const members = component
      .map((id) => claimsById.get(id))
      .filter((claim): claim is Claim => claim !== undefined);
    const pairs = new Set(members.map((claim) => `${claim.subject_id}\u0000${claim.predicate}`));
    if (pairs.size > 1) {
      // A conflict across predicates, or across parts, is one explicit row. Its label names every
      // predicate and part, so the disagreement is shown once and not as two one-sided rows.
      const subjects = [...new Set(members.map((claim) => claim.subject_id))];
      const predicates = [...new Set(members.map((claim) => claim.predicate))];
      addScopedRows(
        `mixed\u0000${members
          .map((claim) => claim.id)
          .sort()
          .join('\u0001')}`,
        subjects[0] ?? '',
        subjects.map((id) => index.nodes.get(id)?.label ?? id).join(' and '),
        predicates.join(' and '),
        members,
      );
      continue;
    }
    const first = members[0];
    if (first !== undefined) {
      addScopedRows(
        `${first.subject_id}\u0000${first.predicate}`,
        first.subject_id,
        undefined,
        first.predicate,
        members,
      );
    }
  }

  const built = [...byKey.entries()].map(([key, entry]) => {
    const claims = bundle.claims.filter((claim) => entry.ids.includes(claim.id));
    const cells: DisputeCell[] = claims.map((claim) => {
      const sourceId = sourceOf(claim);
      const source = sourceId === null ? undefined : index.sources.get(sourceId);
      return {
        claim,
        sourceId,
        publisher: source === undefined ? null : shortPublisher(source.publisher),
        document: source?.title ?? null,
        value: claim.value,
      };
    });
    const listingKeys = new Set(cells.map((cell) => cell.sourceId ?? cell.claim.id));
    const values = new Set(cells.map((cell) => normalizedValue(cell.value)));
    return {
      key,
      subjectId: entry.subjectId,
      label: entry.label ?? index.nodes.get(entry.subjectId)?.label ?? entry.subjectId,
      predicate: entry.predicate,
      cells,
      listings: listingKeys.size,
      values: values.size,
      comparison: entry.comparison,
    };
  });

  const rows = built.sort(
    (a, b) =>
      b.listings - a.listings ||
      a.label.localeCompare(b.label) ||
      a.predicate.localeCompare(b.predicate),
  );

  const columnIds: string[] = [];
  for (const row of rows) {
    for (const cell of row.cells) {
      if (
        cell.sourceId !== null &&
        !columnIds.includes(cell.sourceId) &&
        columnIds.length < MAX_DISPUTE_COLUMNS
      ) {
        columnIds.push(cell.sourceId);
      }
    }
  }
  const columns = columnIds.flatMap((sourceId): DisputeColumn[] => {
    const source = index.sources.get(sourceId);
    if (source === undefined) {
      return [];
    }
    return [
      {
        sourceId,
        publisher: shortPublisher(source.publisher),
        document: source.title,
      },
    ];
  });

  return {
    columns,
    rows: rows.map((row) => ({
      ...row,
      overflow: row.cells.filter(
        (cell) => cell.sourceId === null || !columnIds.includes(cell.sourceId),
      ),
      status: statusSentence(row.listings, row.values),
    })),
  };
}

/** The cells of a row that a column's source gives, in bundle order. A silent source has none. */
export function cellsForColumn(row: DisputeRow, sourceId: string): DisputeCell[] {
  return row.cells.filter((cell) => cell.sourceId === sourceId);
}

/** The disputes about one part, as rows. A part with no dispute has none. */
export function disputesForPart(matrix: DisputeMatrix, nodeId: string): DisputeRow[] {
  return matrix.rows.filter((row) => row.cells.some((cell) => cell.claim.subject_id === nodeId));
}
