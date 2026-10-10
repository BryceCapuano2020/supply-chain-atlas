import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';
import { makeBundle, makeClaim } from '../test/helpers';

import { chainClaimIds, headlineClaim } from './claims';
import { indexBundle } from './resolve';

import type { BundleNode, Claim } from '../contract/types';

describe('chainClaimIds', () => {
  it('collects the node claims, upstream claims and links inside the chain, once each', () => {
    expect(chainClaimIds(testBikeBundle, 'frame')).toEqual([
      'c-frame-spec',
      'c-frame-ship',
      'c-frame-plant',
      'c-material-industry',
    ]);
  });

  it('returns only the node claims when nothing feeds it', () => {
    expect(chainClaimIds(testBikeBundle, 'wheelset')).toEqual(['c-wheel-industry']);
  });

  it('leaves out the claims of context edges: context is not supply (E3)', () => {
    const bundle = makeBundle({
      nodes: [
        ...testBikeBundle.nodes,
        {
          id: 'extra-actor',
          label: 'Extra actor',
          kind: 'actor' as const,
          category: 'maker',
          chain_tier: 2 as const,
          claim_ids: [],
        },
      ],
      edges: [
        ...testBikeBundle.edges,
        {
          id: 'e-context-only',
          source: 'extra-actor',
          target: 'frame',
          relationship: 'customs_context',
          claim_ids: ['c-context-only'],
        },
      ],
    });
    expect(chainClaimIds(bundle, 'frame')).not.toContain('c-context-only');
    expect(chainClaimIds(bundle, 'frame')).toContain('c-frame-spec');
  });

  it('does not walk to a maker that only a context edge links to the part', () => {
    const bundle = makeBundle({
      nodes: [
        ...testBikeBundle.nodes,
        {
          id: 'extra-actor',
          label: 'Extra actor',
          kind: 'actor' as const,
          category: 'maker',
          chain_tier: 2 as const,
          claim_ids: ['c-extra-actor'],
        },
      ],
      edges: [
        ...testBikeBundle.edges,
        {
          id: 'e-context-only',
          source: 'extra-actor',
          target: 'frame',
          relationship: 'made_by_context',
          claim_ids: ['c-context-only'],
        },
      ],
    });
    expect(chainClaimIds(bundle, 'frame')).not.toContain('c-extra-actor');
  });
});

describe('headlineClaim', () => {
  const node = (claimIds: string[]): BundleNode => ({
    id: 'part',
    label: 'Part',
    kind: 'component',
    category: 'part',
    chain_tier: 1,
    claim_ids: claimIds,
  });

  it('prefers a model predicate over a material one', () => {
    const claims = indexBundle(
      makeBundle({
        claims: [
          makeClaim({ id: 'a', predicate: 'material', value: 'Steel' }),
          makeClaim({ id: 'b', predicate: 'listed_model', value: 'Model X' }),
        ],
      }),
    ).claims;
    expect(headlineClaim(node(['a', 'b']), claims)?.value).toBe('Model X');
  });

  it('falls back to the first resolvable claim when no preferred predicate exists', () => {
    const claims = indexBundle(testBikeBundle).claims;
    expect(headlineClaim(node(['missing', 'c-wheel-industry']), claims)?.id).toBe(
      'c-wheel-industry',
    );
  });

  it('returns undefined when no claim resolves', () => {
    expect(headlineClaim(node(['missing']), new Map<string, Claim>())).toBeUndefined();
  });
});
