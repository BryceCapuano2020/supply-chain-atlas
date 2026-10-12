import type { Claim, ProcessStep } from '../contract/types';

/** A process is specific to this build or owner unit only when every cited claim resolves directly. */
export function isDirectProcessStep(
  step: ProcessStep,
  claims: ReadonlyMap<string, Claim>,
): boolean {
  return (
    step.claim_ids.length > 0 &&
    step.claim_ids.every((id) => {
      const scope = claims.get(id)?.scope;
      return scope === 'published_build' || scope === 'owner_unit';
    })
  );
}
