import { indexBundle, unique } from '../../data';

import type { Bundle, ClaimScope } from '../../contract/types';

/** Inputs are assembled by the current reader topic; this helper only removes unrelated claims. */
export interface FocusedEvidenceInput {
  /** Claims directly attached to the current finding or figure. */
  claimIds: readonly string[];
  /** Broader current-part candidate set, used only when the caller has no topic-specific IDs. */
  allClaimIds?: readonly string[] | undefined;
  subjectId?: string | undefined;
  predicate?: string | undefined;
  scope?: ClaimScope | undefined;
}

/**
 * Keep the reader's selected evidence tied to the selected subject/topic. The full topic remains
 * available as `allClaimIds`; this function never invents claims or relies on bundle-specific IDs.
 */
export function selectFocusedEvidence(bundle: Bundle, input: FocusedEvidenceInput): string[] {
  const index = indexBundle(bundle);
  const candidates = unique(input.claimIds.length > 0 ? input.claimIds : (input.allClaimIds ?? []));
  const matched = candidates.filter((id) => {
    const claim = index.claims.get(id);
    return (
      claim !== undefined &&
      (input.subjectId === undefined || claim.subject_id === input.subjectId) &&
      (input.predicate === undefined || claim.predicate === input.predicate) &&
      (input.scope === undefined || claim.scope === input.scope)
    );
  });
  // If refinements don't match (for example a source-backed limitation spans several predicates),
  // preserve the explicitly supplied focused evidence rather than opening an empty drawer.
  return matched.length > 0 || candidates.length === 0 ? matched : candidates;
}
