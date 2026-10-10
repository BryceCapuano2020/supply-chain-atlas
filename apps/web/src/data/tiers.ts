import { resolve, unique } from './resolve';

import type { Bundle, Claim, Tier } from '../contract/types';

/** Statements in each tier. */
export interface TierCounts {
  cited: number;
  probable: number;
}

/**
 * The one tier rule (decision D2). A set of claims is `probable` when it is empty or any claim in
 * it is probable, and `cited` only when every claim is cited. Nothing is drawn as sourced without
 * positive evidence.
 */
export function tierOfClaims(claims: readonly Claim[]): Tier {
  return claims.length === 0 || claims.some((claim) => claim.tier === 'probable')
    ? 'probable'
    : 'cited';
}

/** The tier of a line (an edge, a route, a place, a step) from its claim ids. Unknown ids are ignored. */
export function lineTier(claimIds: readonly string[], claims: ReadonlyMap<string, Claim>): Tier {
  return tierOfClaims(resolve(claimIds, claims));
}

/** Tier counts over claims. Each claim counts once. */
export function countTiers(claims: readonly Claim[]): TierCounts {
  const counts: TierCounts = { cited: 0, probable: 0 };
  for (const claim of claims) {
    counts[claim.tier] += 1;
  }
  return counts;
}

/** Tier counts over the claims that the ids resolve to, each id counted once. */
export function countTierIds(
  claimIds: readonly string[],
  claims: ReadonlyMap<string, Claim>,
): TierCounts {
  return countTiers(resolve(unique(claimIds), claims));
}

/** Tier counts over every claim in the bundle. */
export function tierCounts(bundle: Bundle): TierCounts {
  return countTiers(bundle.claims);
}

/** The claims of each tier, in the order given. */
export function partitionByTier(claims: readonly Claim[]): Record<Tier, Claim[]> {
  return {
    cited: claims.filter((claim) => claim.tier === 'cited'),
    probable: claims.filter((claim) => claim.tier === 'probable'),
  };
}
