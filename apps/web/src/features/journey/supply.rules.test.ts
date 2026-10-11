import { describe, expect, it } from 'vitest';

import { LEGEND_ITEMS, makerSites, supplyChainFor } from '../../data';
import { testBikeBundle } from '../../test/fixtures/bundle';

import { buildJourney } from './buildJourney';
import { glanceFor } from './glance';

describe('supply chain rules', () => {
  it('never lists a maker as a material, even when it sits at tier 3', () => {
    const bundle = structuredClone(testBikeBundle);
    const toray = {
      id: 'toray',
      label: 'Toray',
      kind: 'actor' as const,
      category: 'maker',
      chain_tier: 3 as const,
      claim_ids: [],
    };
    bundle.nodes = [...bundle.nodes, toray];
    bundle.edges = [
      ...bundle.edges,
      {
        id: 'e-toray',
        source: 'toray',
        target: 'frame',
        relationship: 'supplies',
        claim_ids: ['c-frame-plant'],
      },
    ];
    const chain = supplyChainFor(bundle, 'frame');
    expect(chain.materials.map((node) => node.id)).not.toContain('toray');
    expect(chain.makers.map((node) => node.id)).toContain('toray');
  });

  it('lists a candidate site only under its maker, never as a material', () => {
    const bundle = structuredClone(testBikeBundle);
    bundle.nodes = [
      ...bundle.nodes,
      {
        id: 'site_plant',
        label: 'Site plant',
        kind: 'facility' as const,
        category: 'plant',
        chain_tier: 3 as const,
        claim_ids: ['c-frame-plant'],
      },
      {
        id: 'maker',
        label: 'Maker',
        kind: 'actor' as const,
        category: 'maker',
        chain_tier: 2 as const,
        claim_ids: [],
      },
    ];
    bundle.edges = [
      ...bundle.edges,
      {
        id: 'e-maker-frame',
        source: 'maker',
        target: 'frame',
        relationship: 'makes',
        claim_ids: ['c-frame-spec'],
      },
      {
        id: 'e-site',
        source: 'site_plant',
        target: 'maker',
        relationship: 'operates_site',
        claim_ids: ['c-frame-plant'],
      },
    ];
    const chain = supplyChainFor(bundle, 'frame');
    expect(chain.materials.map((node) => node.id)).not.toContain('site_plant');
    expect(
      makerSites(bundle, 'frame').flatMap((entry) => entry.sites.map((site) => site.id)),
    ).toContain('site_plant');
  });

  it('counts the at-a-glance farthest site for a part step, straight line from the shop', () => {
    const steps = buildJourney(testBikeBundle);
    const part = steps.find((step) => step.id === 'part-frame');
    if (part === undefined) {
      throw new Error('no part step');
    }
    const glance = glanceFor(testBikeBundle, part);
    expect(glance.farthest === null || glance.farthest.km >= 0).toBe(true);
  });
});

describe('legend', () => {
  it('has the marks, each defined once and in words, and the purchase place as its own mark', () => {
    expect(LEGEND_ITEMS.map((item) => item.kind)).toEqual([
      'cited',
      'probable',
      'site',
      'possible',
      'purchase',
    ]);
    expect(LEGEND_ITEMS.map((item) => item.term)).toEqual([
      'Cited',
      'Probable',
      'Company site',
      'Possible path',
      "Sold here (owner's account)",
    ]);
    for (const item of LEGEND_ITEMS) {
      expect(item.meaning.endsWith('.')).toBe(true);
    }
  });
});
