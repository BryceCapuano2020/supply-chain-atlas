import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';

import {
  candidateSites,
  isContextRelationship,
  supplyChainFor,
  supplyEdges,
  upstreamIds,
} from './supply';

import type { Bundle, Edge } from '../contract/types';

function withEdges(extra: Edge[]): Bundle {
  return { ...structuredClone(testBikeBundle), edges: [...testBikeBundle.edges, ...extra] };
}

function edge(id: string, source: string, target: string, relationship: string): Edge {
  return { id, source, target, relationship, claim_ids: ['c-company'] };
}

describe('isContextRelationship', () => {
  it('flags relationships that end in _context or _context_only', () => {
    expect(isContextRelationship('customs_record_context')).toBe(true);
    expect(isContextRelationship('company_process_context_only')).toBe(true);
    expect(isContextRelationship('made_by')).toBe(false);
    expect(isContextRelationship('context_made_by')).toBe(false);
  });
});

describe('supplyEdges', () => {
  it('drops context edges and self loops', () => {
    const bundle = withEdges([
      edge('e-ctx', 'test_cycle', 'frame', 'made_by_context'),
      edge('e-self', 'frame', 'frame', 'made_from'),
    ]);
    const ids = supplyEdges(bundle).map((item) => item.id);
    expect(ids).not.toContain('e-ctx');
    expect(ids).not.toContain('e-self');
    expect(ids).toContain('e-plant-frame');
  });
});

describe('upstreamIds', () => {
  it('walks upstream, nearest first, through actors and each id once', () => {
    const bundle = withEdges([edge('e-brand-frame', 'test_cycle', 'frame', 'made_by')]);
    expect(upstreamIds(bundle, 'frame')).toEqual([
      'frame_plant',
      'material_aluminium',
      'test_cycle',
    ]);
  });

  it('does not follow a context edge, even when it is the only link to an actor', () => {
    const bundle = withEdges([edge('e-ctx', 'test_cycle', 'frame', 'made_by_context')]);
    expect(upstreamIds(bundle, 'frame')).not.toContain('test_cycle');
  });

  it('never includes the start node, even on a cycle', () => {
    const bundle = withEdges([edge('e-loop', 'frame', 'frame_plant', 'made_from')]);
    const ids = upstreamIds(bundle, 'frame');
    expect(ids).not.toContain('frame');
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('candidateSites', () => {
  it('finds facilities a maker operates, whichever way the edge points, once each', () => {
    const bundle = withEdges([
      edge('e-site-a', 'test_cycle', 'frame_plant', 'operates_site'),
      edge('e-site-b', 'frame_plant', 'test_cycle', 'operates_site'),
    ]);
    expect(candidateSites(bundle, ['test_cycle'], new Set()).map((node) => node.id)).toEqual([
      'frame_plant',
    ]);
  });

  it('leaves out sites already in the excluded set and non-facility nodes', () => {
    const bundle = withEdges([edge('e-site', 'test_cycle', 'frame_plant', 'operates_site')]);
    expect(candidateSites(bundle, ['test_cycle'], new Set(['frame_plant']))).toEqual([]);
    expect(candidateSites(bundle, ['test_cycle'], new Set(['x']))).toHaveLength(1);
  });
});

describe('supplyChainFor', () => {
  it('lists a plant that only its company operates as a site under the maker, not as a maker', () => {
    const bundle = withEdges([
      edge('e-brand-frame', 'test_cycle', 'frame', 'made_by'),
      edge('e-site-real', 'site_real', 'test_cycle', 'operates_site'),
    ]);
    const withPlant = {
      ...bundle,
      nodes: [
        ...bundle.nodes,
        {
          id: 'site_real',
          label: 'Real Plant',
          kind: 'facility' as const,
          category: 'facility',
          chain_tier: 2 as const,
          claim_ids: [],
        },
      ],
    };
    const chain = supplyChainFor(withPlant, 'frame');
    expect(chain.makers.map((node) => node.id)).not.toContain('site_real');
    expect(chain.makers.map((node) => node.id)).toContain('test_cycle');
    expect(chain.sites.map((node) => node.id)).toEqual(['site_real']);
  });

  it('splits the chain into makers, candidate sites and materials', () => {
    const bundle = withEdges([
      edge('e-brand-frame', 'test_cycle', 'frame', 'made_by'),
      edge('e-site', 'test_cycle', 'site_b', 'operates_site'),
    ]);
    const bundleWithSite = {
      ...bundle,
      nodes: [
        ...bundle.nodes,
        {
          id: 'site_b',
          label: 'Test Site B',
          kind: 'facility' as const,
          category: 'facility',
          chain_tier: 2 as const,
          claim_ids: [],
        },
      ],
    };
    const chain = supplyChainFor(bundleWithSite, 'frame');
    expect(chain.makers.map((node) => node.id)).toEqual(['frame_plant', 'test_cycle']);
    expect(chain.sites.map((node) => node.id)).toEqual(['site_b']);
    expect(chain.materials.map((node) => node.id)).toEqual(['material_aluminium']);
  });

  it('returns an empty chain for a node with no upstream', () => {
    expect(supplyChainFor(testBikeBundle, 'test_cycle')).toEqual({
      makers: [],
      sites: [],
      materials: [],
    });
  });
});

describe('upstreamIds stops at a finished product (C13)', () => {
  it('does not walk through a chain_tier 0 node other than the start node', () => {
    const bundle = withEdges([edge('e-product-frame', 'product', 'frame', 'listed_component')]);
    const bundleWithProduct = {
      ...bundle,
      nodes: [
        ...bundle.nodes,
        {
          id: 'product',
          label: 'Product',
          kind: 'product' as const,
          category: 'product',
          chain_tier: 0 as const,
          claim_ids: [],
        },
        {
          id: 'sibling',
          label: 'Sibling',
          kind: 'component' as const,
          category: 'part',
          chain_tier: 1 as const,
          claim_ids: [],
        },
      ],
      edges: [...bundle.edges, edge('e-sibling-product', 'sibling', 'product', 'listed_component')],
    };
    expect(upstreamIds(bundleWithProduct, 'frame')).toContain('product');
    expect(upstreamIds(bundleWithProduct, 'frame')).not.toContain('sibling');
  });
});

describe('upstreamIds evidence mode', () => {
  it('follows context edges and does not stop at a finished product, as the parts index counts evidence', () => {
    const bundle = withEdges([edge('e-ctx', 'test_cycle', 'frame', 'made_by_context')]);
    expect(upstreamIds(bundle, 'frame', { evidence: true })).toContain('test_cycle');
    expect(upstreamIds(bundle, 'frame')).not.toContain('test_cycle');
  });
});
