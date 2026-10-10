import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';
import { must } from '../test/helpers';

import { conflictPairs } from './conflicts';

import type { Bundle, Claim } from '../contract/types';

function withConflicts(bundle: Bundle): Bundle {
  const [first, second, third] = bundle.claims;
  if (first === undefined || second === undefined || third === undefined) {
    throw new Error('fixture needs three claims');
  }
  const claims: Claim[] = bundle.claims.map((claim) => {
    if (claim.id === first.id) {
      return { ...claim, conflicts_with: [second.id] };
    }
    if (claim.id === second.id) {
      return { ...claim, conflicts_with: [first.id, third.id] };
    }
    return claim;
  });
  return { ...bundle, claims };
}

describe('conflictPairs', () => {
  it('returns each recorded conflict once, from either direction', () => {
    const bundle = withConflicts(testBikeBundle);
    const pairs = conflictPairs(bundle);
    const keys = pairs.map((pair) => pair.id);
    expect(new Set(keys).size).toBe(keys.length);
    expect(pairs).toHaveLength(2);
  });

  it('gives each side its claim and the title and publisher of its first source', () => {
    const pair = must(conflictPairs(withConflicts(testBikeBundle))[0], 'a conflict pair');
    expect(pair.first.claim.id).not.toBe(pair.second.claim.id);
    const cited = pair.first.claim.citations[0];
    const source = testBikeBundle.sources.find((s) => s.id === cited?.source_id);
    expect(pair.first.sourceTitle).toBe(source?.title ?? null);
  });

  it('keeps only pairs about the given parts when a scope is given', () => {
    const bundle = withConflicts(testBikeBundle);
    const subject = must(bundle.claims[0], 'a claim').subject_id;
    expect(conflictPairs(bundle, new Set([subject])).length).toBeGreaterThan(0);
    expect(conflictPairs(bundle, new Set(['no-such-node']))).toEqual([]);
  });

  it('ignores conflicts that name a claim the bundle does not hold', () => {
    const bundle = withConflicts(testBikeBundle);
    const claims = bundle.claims.map((claim) => ({ ...claim, conflicts_with: ['missing'] }));
    expect(conflictPairs({ ...bundle, claims })).toEqual([]);
  });
});
