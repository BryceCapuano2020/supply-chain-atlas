import { describe, expect, it } from 'vitest';
import type { Claim } from '../contract/types';
import { testBikeBundle } from '../test/fixtures/bundle';
import { claimsTier, formatDay, mastheadFacts, nodeTier, sourceKindCounts } from './facts';

describe('mastheadFacts', () => {
  it('counts components, sources, claims by tier and open questions from the bundle', () => {
    expect(mastheadFacts(testBikeBundle)).toEqual({
      components: testBikeBundle.nodes.filter((node) => node.kind === 'component').length,
      sources: testBikeBundle.sources.length,
      cited: testBikeBundle.claims.filter((claim) => claim.tier === 'cited').length,
      probable: testBikeBundle.claims.filter((claim) => claim.tier === 'probable').length,
      openQuestions: testBikeBundle.gaps.length,
    });
  });
});

describe('sourceKindCounts', () => {
  it('groups sources by kind, most common first', () => {
    const counts = sourceKindCounts({
      ...testBikeBundle,
      sources: [
        { ...testBikeBundle.sources[0]!, id: 'a', kind: 'retailer' },
        { ...testBikeBundle.sources[0]!, id: 'b', kind: 'manufacturer' },
        { ...testBikeBundle.sources[0]!, id: 'c', kind: 'manufacturer' },
      ],
    });
    expect(counts).toEqual([
      { kind: 'manufacturer', count: 2 },
      { kind: 'retailer', count: 1 },
    ]);
  });
});

describe('claimsTier and nodeTier', () => {
  const claims = new Map<string, Claim>(testBikeBundle.claims.map((claim) => [claim.id, claim]));

  it('is cited only when every resolvable claim is cited', () => {
    expect(claimsTier(['c-frame-spec', 'c-frame-ship'], claims)).toBe('cited');
  });

  it('is probable when any claim is probable, when none resolve, or when there are none', () => {
    expect(claimsTier(['c-frame-spec', 'c-material-industry'], claims)).toBe('probable');
    expect(claimsTier(['missing'], claims)).toBe('probable');
    expect(claimsTier([], claims)).toBe('probable');
  });

  it('reads a node tier from its own claims', () => {
    const frame = testBikeBundle.nodes.find((node) => node.id === 'frame')!;
    expect(nodeTier(frame, claims)).toBe('cited');
    const material = testBikeBundle.nodes.find((node) => node.id === 'material_aluminium')!;
    expect(nodeTier(material, claims)).toBe('probable');
  });
});

describe('formatDay', () => {
  it('formats a date or a timestamp as a UTC day', () => {
    expect(formatDay('2026-01-15')).toBe('15 Jan 2026');
    expect(formatDay('2026-10-10T07:35:40.149321Z')).toBe('10 Oct 2026');
  });

  it('returns unparseable input unchanged', () => {
    expect(formatDay('not a date')).toBe('not a date');
  });
});
