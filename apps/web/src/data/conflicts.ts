import { indexBundle } from './resolve';

import type { Bundle, Claim } from '../contract/types';

/** One side of a disagreement: a claim, and the source it is cited to. */
export interface ConflictSide {
  claim: Claim;
  /** The title of the first cited source, or null when the claim cites nothing. */
  sourceTitle: string | null;
  publisher: string | null;
}

/** Two claims that a bundle says conflict. Each pair appears once. */
export interface ConflictPair {
  id: string;
  subjectId: string;
  first: ConflictSide;
  second: ConflictSide;
}

function sideOf(bundle: Bundle, claim: Claim): ConflictSide {
  const citation = claim.citations[0];
  const source =
    citation === undefined ? undefined : indexBundle(bundle).sources.get(citation.source_id);
  return {
    claim,
    sourceTitle: source?.title ?? null,
    publisher: source?.publisher ?? null,
  };
}

/**
 * The conflicts recorded in the bundle (`conflicts_with`), each pair once, in bundle order. With
 * `subjectIds`, only pairs whose statements are about one of those nodes are returned.
 */
export function conflictPairs(bundle: Bundle, subjectIds?: ReadonlySet<string>): ConflictPair[] {
  const claims = indexBundle(bundle).claims;
  const seen = new Set<string>();
  const pairs: ConflictPair[] = [];
  for (const claim of bundle.claims) {
    for (const otherId of claim.conflicts_with) {
      const other = claims.get(otherId);
      if (other === undefined || other.id === claim.id) {
        continue;
      }
      const key = [claim.id, other.id].sort().join('|');
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      if (
        subjectIds !== undefined &&
        !subjectIds.has(claim.subject_id) &&
        !subjectIds.has(other.subject_id)
      ) {
        continue;
      }
      pairs.push({
        id: key,
        subjectId: claim.subject_id,
        first: sideOf(bundle, claim),
        second: sideOf(bundle, other),
      });
    }
  }
  return pairs;
}
