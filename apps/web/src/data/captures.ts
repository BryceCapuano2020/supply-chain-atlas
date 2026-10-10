import type { Claim, Snapshot } from '../contract/types';

/** A capture method with this suffix means the source could not be re-read to confirm the quote. */
const UNVERIFIED_SUFFIX = '_unverified';

/** True when the snapshot's source could not be re-read to confirm the quote it is cited for. */
export function isUnverifiedSnapshot(snapshot: Snapshot | undefined): boolean {
  return snapshot?.capture_method.endsWith(UNVERIFIED_SUFFIX) === true;
}

/** The citations of the given claims whose snapshot could not be re-verified. A citation is one quote. */
export function unverifiedCitationCount(
  claims: readonly Claim[],
  snapshots: ReadonlyMap<string, Snapshot>,
): number {
  return claims.reduce(
    (total, claim) =>
      total +
      claim.citations.filter((citation) =>
        isUnverifiedSnapshot(snapshots.get(citation.snapshot_id)),
      ).length,
    0,
  );
}

/** The count in words: "1 quote could not be checked again", "5 quotes could not be checked again". */
export function unverifiedCountSentence(count: number): string {
  return `${count} ${count === 1 ? 'quote' : 'quotes'} could not be checked again`;
}
