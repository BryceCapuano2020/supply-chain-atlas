import { describe, expect, it } from 'vitest';
import type { Bundle, Edge, ProcessStep } from '../contract/types';
import { testBikeBundle } from '../test/fixtures/bundle';
import {
  chainForNode,
  claimsForNode,
  edgeTier,
  indexBundle,
  placesForNode,
  processesForNode,
  routesForNode,
  tierCounts,
} from './selectors';

const ids = <T extends { id: string }>(items: readonly T[]): string[] =>
  items.map((item) => item.id);

function withBundle(patch: Partial<Bundle>): Bundle {
  return { ...structuredClone(testBikeBundle), ...patch };
}

describe('indexBundle', () => {
  it('maps every collection by id', () => {
    const index = indexBundle(testBikeBundle);

    expect(index.nodes.get('frame')?.label).toBe('Frame');
    expect(index.claims.get('c-frame-spec')?.tier).toBe('cited');
    expect(index.sources.get('src-industry')?.kind).toBe('industry_data');
    expect(index.snapshots.get('snap-brand')?.source_id).toBe('src-brand');
    expect(index.places.get('pl-mill')?.country).toBe('US');
    expect(index.nodes.size).toBe(testBikeBundle.nodes.length);
    expect(index.claims.size).toBe(testBikeBundle.claims.length);
  });

  it('returns undefined for ids that are not in the bundle', () => {
    expect(indexBundle(testBikeBundle).nodes.get('missing')).toBeUndefined();
  });
});

describe('edgeTier', () => {
  const claims = indexBundle(testBikeBundle).claims;
  const edge = (claim_ids: string[]): Edge => ({
    id: 'e',
    source: 'a',
    target: 'b',
    relationship: 'r',
    claim_ids,
  });

  it('is probable when every claim is probable', () => {
    const wheelsetEdge = testBikeBundle.edges.find((item) => item.id === 'e-wheelset-bike');
    expect(wheelsetEdge).toBeDefined();
    expect(edgeTier(wheelsetEdge as Edge, claims)).toBe('probable');
  });

  it('is cited when every claim is cited', () => {
    expect(edgeTier(edge(['c-frame-spec']), claims)).toBe('cited');
  });

  it('is cited when claims are mixed', () => {
    expect(edgeTier(edge(['c-frame-spec', 'c-wheel-industry']), claims)).toBe('cited');
  });

  it('is cited when a claim id is unknown, because probable needs positive evidence', () => {
    expect(edgeTier(edge(['c-wheel-industry', 'c-unknown']), claims)).toBe('cited');
  });

  it('is cited when the edge has no claims', () => {
    expect(edgeTier(edge([]), claims)).toBe('cited');
  });
});

describe('claimsForNode', () => {
  it('returns the claims listed on the node, in node order', () => {
    expect(ids(claimsForNode(testBikeBundle, 'frame'))).toEqual(['c-frame-spec', 'c-frame-ship']);
  });

  it('skips claim ids that do not exist', () => {
    const bundle = withBundle({
      nodes: testBikeBundle.nodes.map((node) =>
        node.id === 'frame' ? { ...node, claim_ids: ['missing', 'c-frame-spec'] } : node,
      ),
    });
    expect(ids(claimsForNode(bundle, 'frame'))).toEqual(['c-frame-spec']);
  });

  it('returns an empty list for an unknown node', () => {
    expect(claimsForNode(testBikeBundle, 'nope')).toEqual([]);
  });
});

describe('placesForNode and routesForNode', () => {
  it('finds places that list the node', () => {
    expect(ids(placesForNode(testBikeBundle, 'frame'))).toEqual(['pl-plant']);
    expect(ids(placesForNode(testBikeBundle, 'frame_plant'))).toEqual(['pl-plant']);
    expect(placesForNode(testBikeBundle, 'wheelset')).toEqual([]);
  });

  it('finds routes that touch the node', () => {
    expect(ids(routesForNode(testBikeBundle, 'frame'))).toEqual([
      'rt-frame-to-assembly',
      'rt-material-to-plant',
    ]);
    expect(routesForNode(testBikeBundle, 'bike')).toEqual([]);
  });
});

describe('processesForNode', () => {
  it('returns steps for the node sorted by order', () => {
    const step = (id: string, order: number): ProcessStep => ({
      id,
      node_id: 'frame',
      order,
      title: id,
      summary: 'Fixture step.',
      place_id: null,
      claim_ids: ['c-frame-spec'],
    });
    const bundle = withBundle({
      processes: [step('ps-late', 3), step('ps-paint', 2), ...testBikeBundle.processes],
    });

    expect(ids(processesForNode(bundle, 'frame'))).toEqual(['ps-weld', 'ps-paint', 'ps-late']);
  });

  it('does not reorder the bundle array', () => {
    const before = ids(testBikeBundle.processes);
    processesForNode(testBikeBundle, 'bike');
    expect(ids(testBikeBundle.processes)).toEqual(before);
  });

  it('returns an empty list for a node without steps', () => {
    expect(processesForNode(testBikeBundle, 'wheelset')).toEqual([]);
  });
});

describe('chainForNode', () => {
  it('walks edges backwards from the product and groups upstream nodes by chain_tier', () => {
    const groups = chainForNode(testBikeBundle, 'bike');

    expect(ids(groups[1])).toEqual(['frame', 'wheelset']);
    expect(ids(groups[2])).toEqual(['frame_plant']);
    expect(ids(groups[3])).toEqual(['material_aluminium']);
  });

  it('starts from a component and reaches its factory and material', () => {
    const groups = chainForNode(testBikeBundle, 'frame');

    expect(groups[1]).toEqual([]);
    expect(ids(groups[2])).toEqual(['frame_plant']);
    expect(ids(groups[3])).toEqual(['material_aluminium']);
  });

  it('returns nothing for a node with no upstream edges', () => {
    expect(chainForNode(testBikeBundle, 'material_aluminium')).toEqual({ 1: [], 2: [], 3: [] });
  });

  it('never includes the start node and terminates on cycles', () => {
    const bundle = withBundle({
      edges: [
        ...testBikeBundle.edges,
        { id: 'e-cycle', source: 'bike', target: 'frame', relationship: 'loop', claim_ids: [] },
      ],
    });
    const groups = chainForNode(bundle, 'frame');

    expect(ids(groups[1])).toEqual(['wheelset']);
    expect(ids(groups[2])).toEqual(['frame_plant']);
    expect(ids(groups[3])).toEqual(['material_aluminium']);
  });

  it('ignores edges whose source node is not in the bundle', () => {
    const bundle = withBundle({
      edges: [{ id: 'e-ghost', source: 'ghost', target: 'bike', relationship: 'x', claim_ids: [] }],
    });
    expect(chainForNode(bundle, 'bike')).toEqual({ 1: [], 2: [], 3: [] });
  });
});

describe('tierCounts', () => {
  it('counts cited and probable claims', () => {
    expect(tierCounts(testBikeBundle)).toEqual({ cited: 5, probable: 2 });
  });

  it('returns zeros for a bundle with no claims', () => {
    expect(tierCounts(withBundle({ claims: [] }))).toEqual({ cited: 0, probable: 0 });
  });
});
