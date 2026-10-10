import type { Bundle, Claim, SourceKind, Tier, BundleNode } from '../contract/types';
import { tierCounts } from '../data/selectors';

export interface MastheadFacts {
  components: number;
  sources: number;
  cited: number;
  probable: number;
  openQuestions: number;
}

export function mastheadFacts(bundle: Bundle): MastheadFacts {
  const counts = tierCounts(bundle);
  return {
    components: bundle.nodes.filter((node) => node.kind === 'component').length,
    sources: bundle.sources.length,
    cited: counts.cited,
    probable: counts.probable,
    openQuestions: bundle.gaps.length,
  };
}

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

/**
 * Tier of a node, from its own claims. Probable when any claim is probable or none resolve,
 * so nothing is shown as cited without evidence.
 */
export function nodeTier(node: BundleNode, claims: ReadonlyMap<string, Claim>): Tier {
  return claimsTier(node.claim_ids, claims);
}

export function claimsTier(claimIds: readonly string[], claims: ReadonlyMap<string, Claim>): Tier {
  const resolved = claimIds.flatMap((id) => {
    const claim = claims.get(id);
    return claim === undefined ? [] : [claim];
  });
  if (resolved.length === 0 || resolved.some((claim) => claim.tier === 'probable')) {
    return 'probable';
  }
  return 'cited';
}

const DAY = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** A bundle date or timestamp as a day in UTC, for example `10 Oct 2026`. */
export function formatDay(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : DAY.format(date);
}

export const SOURCE_KIND_LABEL: Record<SourceKind, string> = {
  manufacturer: 'Manufacturer',
  retailer: 'Retailer',
  government: 'Government',
  reportage: 'Reportage',
  regulatory_mirror: 'Regulatory record',
  owner_anecdote: 'Owner account',
  owner_statement: 'Owner statement',
  contractor: 'Contractor',
  industry_reporting: 'Industry reporting',
  manufacturer_catalog: 'Manufacturer catalogue',
  industry_data: 'Industry data',
  trade_statistics: 'Trade statistics',
  government_data: 'Government data',
};
