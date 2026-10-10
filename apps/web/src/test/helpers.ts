import { testBikeBundle } from './fixtures/bundle';

import type { Bundle, Claim, ProcessStep, Source } from '../contract/types';

export function fixtureClaim(id: string): Claim {
  const claim = testBikeBundle.claims.find((candidate) => candidate.id === id);
  if (claim === undefined) {
    throw new Error(`No fixture claim ${id}`);
  }
  return claim;
}

/** A copy of the fixture bundle with the given parts replaced. Each call returns fresh data. */
export function makeBundle(patch: Partial<Bundle> = {}): Bundle {
  return { ...structuredClone(testBikeBundle), ...structuredClone(patch) };
}

/** A small cited claim on the fixture's frame, unless overridden. */
export function makeClaim(patch: Partial<Claim> & Pick<Claim, 'id'>): Claim {
  return {
    subject_id: 'frame',
    predicate: 'material',
    value: 'value',
    statement: `Statement for ${patch.id}.`,
    status: 'documented',
    scope: 'published_build',
    tier: 'cited',
    citations: [
      {
        source_id: 'src-brand',
        snapshot_id: 'snap-brand',
        locator: 'specification table',
        quote: 'quoted text',
      },
    ],
    premise_claim_ids: [],
    conflicts_with: [],
    ...patch,
  };
}

export function makeStep(patch: Partial<ProcessStep> & Pick<ProcessStep, 'id'>): ProcessStep {
  return {
    node_id: 'frame',
    order: 1,
    title: 'Step',
    summary: 'Summary.',
    place_id: null,
    claim_ids: ['c-frame-spec'],
    ...patch,
  };
}

/** The same source with its URL removed, the way an owner statement with no public link is recorded. */
export function withoutUrl(source: Source): Source {
  return { ...source, url: null };
}

/** The value, or a thrown error that names what is missing. For test code that has already looked the value up. */
export function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) {
    throw new Error(`Expected ${what}`);
  }
  return value;
}
