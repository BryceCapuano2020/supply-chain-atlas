import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';

import { buildChapter } from './chapterModel';

import type { Claim } from '../contract/types';

const claims = new Map<string, Claim>(testBikeBundle.claims.map((claim) => [claim.id, claim]));

describe('buildChapter', () => {
  it('describes a part: its headline, makers and materials', () => {
    const chapter = buildChapter(testBikeBundle, 'frame', claims);
    expect(chapter?.node.label).toBe('Frame');
    expect(chapter?.headline?.id).toBe('c-frame-spec');
    expect(chapter?.makers.map((row) => row.node.id)).toEqual(['frame_plant']);
    expect(chapter?.makers[0]?.tier).toBe('cited');
    expect(chapter?.materials.map((row) => row.node.id)).toEqual(['material_aluminium']);
    expect(chapter?.materials[0]?.tier).toBe('probable');
    expect(chapter?.makers.flatMap((row) => row.sites)).toEqual([]);
  });

  it('includes the claims behind the part, its makers and its materials as evidence', () => {
    const chapter = buildChapter(testBikeBundle, 'frame', claims);
    expect(chapter?.claimIds).toEqual(
      expect.arrayContaining(['c-frame-spec', 'c-frame-plant', 'c-material-industry']),
    );
    expect(new Set(chapter?.claimIds).size).toBe(chapter?.claimIds.length);
  });

  it('returns null for a node that is not in the bundle', () => {
    expect(buildChapter(testBikeBundle, 'nope', claims)).toBeNull();
  });

  it('lists the candidate sites of an actor maker, and leaves out sites already upstream', () => {
    const bundle = {
      ...structuredClone(testBikeBundle),
      edges: [
        ...testBikeBundle.edges,
        {
          id: 'e-maker-site',
          source: 'test_cycle',
          target: 'frame_plant',
          relationship: 'operates_site',
          claim_ids: ['c-company'],
        },
        {
          id: 'e-brand-frame',
          source: 'test_cycle',
          target: 'frame',
          relationship: 'made_by',
          claim_ids: ['c-company'],
        },
      ],
    };
    const chapter = buildChapter(bundle, 'frame', claims);
    expect(chapter?.makers.map((row) => row.node.id)).toEqual(['frame_plant', 'test_cycle']);
    expect(chapter?.makers.flatMap((row) => row.sites)).toEqual([]);

    const withSite = {
      ...structuredClone(testBikeBundle),
      nodes: [
        ...testBikeBundle.nodes,
        {
          id: 'site_b',
          label: 'Test Site B',
          kind: 'facility' as const,
          category: 'facility',
          chain_tier: 2 as const,
          claim_ids: ['c-company'],
        },
      ],
      edges: [
        ...bundle.edges,
        {
          id: 'e-site-b',
          source: 'test_cycle',
          target: 'site_b',
          relationship: 'operates_site',
          claim_ids: ['c-company'],
        },
      ],
    };
    const chapterWithSite = buildChapter(withSite, 'frame', claims);
    const maker = chapterWithSite?.makers.find((row) => row.node.id === 'test_cycle');
    expect(maker?.sites.map((row) => row.node.id)).toEqual(['site_b']);
    expect(maker?.sites[0]?.claimIds).toContain('c-company');
    expect(chapterWithSite?.makers.flatMap((row) => row.sites).length).toBe(1);
  });
});
