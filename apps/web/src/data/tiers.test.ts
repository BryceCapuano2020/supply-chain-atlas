import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';
import { fixtureClaim, makeClaim } from '../test/helpers';

import { indexBundle } from './resolve';
import {
  countTierIds,
  countTiers,
  lineTier,
  partitionByTier,
  tierCounts,
  tierOfClaims,
} from './tiers';

describe('tierOfClaims: the one tier rule (D2)', () => {
  it('is cited when every claim is cited', () => {
    expect(tierOfClaims([fixtureClaim('c-frame-plant')])).toBe('cited');
  });

  it('is probable when any claim is probable', () => {
    expect(tierOfClaims([fixtureClaim('c-frame-plant'), fixtureClaim('c-material-industry')])).toBe(
      'probable',
    );
  });

  it('is probable when there are no claims, so nothing shows as cited without evidence', () => {
    expect(tierOfClaims([])).toBe('probable');
  });
});

describe('lineTier', () => {
  const claims = indexBundle(testBikeBundle).claims;

  it('takes the tier of the claims its ids resolve to', () => {
    expect(lineTier(['c-frame-plant'], claims)).toBe('cited');
    expect(lineTier(['c-frame-plant', 'c-material-industry'], claims)).toBe('probable');
  });

  it('ignores unknown ids when the rest are cited', () => {
    expect(lineTier(['missing', 'c-frame-plant'], claims)).toBe('cited');
  });

  it('is probable when no id resolves or the list is empty', () => {
    expect(lineTier(['missing'], claims)).toBe('probable');
    expect(lineTier([], claims)).toBe('probable');
  });
});

describe('counting', () => {
  it('counts cited and probable claims', () => {
    const claims = [fixtureClaim('c-frame-spec'), fixtureClaim('c-material-industry')];
    expect(countTiers(claims)).toEqual({ cited: 1, probable: 1 });
    expect(countTiers([])).toEqual({ cited: 0, probable: 0 });
  });

  it('counts each id once, and ignores ids that do not resolve', () => {
    const claims = indexBundle(testBikeBundle).claims;
    expect(countTierIds(['c-frame-spec', 'c-frame-spec', 'missing'], claims)).toEqual({
      cited: 1,
      probable: 0,
    });
  });

  it('counts every claim of the bundle for the bundle total', () => {
    const counts = tierCounts(testBikeBundle);
    expect(counts.cited + counts.probable).toBe(testBikeBundle.claims.length);
  });

  it('counts a claim by its own tier, not by the rest of its list', () => {
    expect(countTiers([makeClaim({ id: 'p', tier: 'probable' })])).toEqual({
      cited: 0,
      probable: 1,
    });
  });
});

describe('partitionByTier', () => {
  it('splits claims into tiers and keeps their order', () => {
    const claims = [
      fixtureClaim('c-material-industry'),
      fixtureClaim('c-frame-spec'),
      fixtureClaim('c-wheel-industry'),
    ];
    const groups = partitionByTier(claims);
    expect(groups.cited.map((claim) => claim.id)).toEqual(['c-frame-spec']);
    expect(groups.probable.map((claim) => claim.id)).toEqual([
      'c-material-industry',
      'c-wheel-industry',
    ]);
  });
});
