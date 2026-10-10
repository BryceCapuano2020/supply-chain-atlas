import type { Bundle, SourceKind } from '../contract/types';

export interface SourceKindCount {
  kind: SourceKind;
  count: number;
}

/** Sources grouped by kind, most common first. Kinds are listed in the order they first appear when counts tie. */
export function sourceKindCounts(bundle: Bundle): SourceKindCount[] {
  const counts = new Map<SourceKind, number>();
  for (const source of bundle.sources) {
    counts.set(source.kind, (counts.get(source.kind) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([kind, count]) => ({ kind, count }))
    .sort((a, b) => b.count - a.count);
}
