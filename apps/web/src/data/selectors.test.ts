import { describe, expect, it } from 'vitest';
import type { Bundle, Claim, Edge, ProcessStep } from '../contract/types';
import { testBikeBundle } from '../test/fixtures/bundle';
import {
  chainForNode,
  claimsForNode,
  edgeTier,
  gapsForNode,
  indexBundle,
  lineTier,
  nodeTierSummary,
  partsForNode,
  placesForNode,
  processesForNode,
  routesForNode,
  routeTier,
  snapshotForCitation,
  sourceForCitation,
  tierCounts,
  upstreamEdges,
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

describe('lineTier and edgeTier', () => {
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
    expect(lineTier(['c-frame-spec', 'c-frame-ship'], claims)).toBe('cited');
  });

  it('is probable when claims are mixed, because any probable claim makes the line probable', () => {
    expect(edgeTier(edge(['c-frame-spec', 'c-wheel-industry']), claims)).toBe('probable');
  });

  it('is probable when a probable claim sits beside an unknown id', () => {
    expect(edgeTier(edge(['c-wheel-industry', 'c-unknown']), claims)).toBe('probable');
  });

  it('ignores unknown ids when every resolvable claim is cited', () => {
    expect(edgeTier(edge(['c-frame-spec', 'c-unknown']), claims)).toBe('cited');
  });

  it('is probable when no claim id resolves', () => {
    expect(edgeTier(edge(['c-unknown']), claims)).toBe('probable');
  });

  it('is probable when the edge has no claims', () => {
    expect(edgeTier(edge([]), claims)).toBe('probable');
    expect(lineTier([], claims)).toBe('probable');
  });
});

describe('routeTier', () => {
  const claims = indexBundle(testBikeBundle).claims;

  it('agrees with the stored tier of every fixture route', () => {
    for (const route of testBikeBundle.routes) {
      expect(routeTier(route, claims), route.id).toBe(route.tier);
    }
  });

  it('follows the same rule as edges, including the empty and unknown cases', () => {
    const route = (claim_ids: string[]) => ({ ...testBikeBundle.routes[0]!, claim_ids });

    expect(routeTier(route([]), claims)).toBe('probable');
    expect(routeTier(route(['c-unknown']), claims)).toBe('probable');
    expect(routeTier(route(['c-frame-ship', 'c-material-industry']), claims)).toBe('probable');
    expect(routeTier(route(['c-frame-ship', 'c-unknown']), claims)).toBe('cited');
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

describe('partsForNode', () => {
  it('returns every part drawn for a component, in illustration order', () => {
    expect(partsForNode(testBikeBundle.illustration, 'wheelset').map((p) => p.group_id)).toEqual([
      'wheelset',
      'wheelset_rear',
    ]);
  });

  it('returns one part for a single-part component', () => {
    expect(partsForNode(testBikeBundle.illustration, 'frame').map((p) => p.group_id)).toEqual([
      'frame',
    ]);
  });

  it('returns an empty list for a node with no part or an unknown node', () => {
    expect(partsForNode(testBikeBundle.illustration, 'frame_plant')).toEqual([]);
    expect(partsForNode(testBikeBundle.illustration, 'nope')).toEqual([]);
  });
});

describe('gapsForNode', () => {
  it('returns the gaps that list the node', () => {
    expect(ids(gapsForNode(testBikeBundle, 'wheelset'))).toEqual(['gap-rims']);
  });

  it('returns an empty list when no gap names the node', () => {
    expect(gapsForNode(testBikeBundle, 'frame')).toEqual([]);
    expect(gapsForNode(testBikeBundle, 'nope')).toEqual([]);
  });
});

describe('upstreamEdges', () => {
  it('returns only the edges that point directly into the node', () => {
    expect(ids(upstreamEdges(testBikeBundle, 'bike'))).toEqual([
      'e-frame-bike',
      'e-wheelset-bike',
      'e-brand-bike',
    ]);
    expect(ids(upstreamEdges(testBikeBundle, 'frame'))).toEqual([
      'e-plant-frame',
      'e-material-frame',
    ]);
  });

  it('does not include edges from further upstream', () => {
    expect(ids(upstreamEdges(testBikeBundle, 'bike'))).not.toContain('e-plant-frame');
  });

  it('returns an empty list for a node with nothing upstream', () => {
    expect(upstreamEdges(testBikeBundle, 'material_aluminium')).toEqual([]);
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

describe('nodeTierSummary', () => {
  it('counts the node and its whole upstream chain, which for the product is every claim', () => {
    expect(nodeTierSummary(testBikeBundle, 'bike')).toEqual(tierCounts(testBikeBundle));
    expect(nodeTierSummary(testBikeBundle, 'bike')).toEqual({ cited: 5, probable: 2 });
  });

  it('counts a component own claims plus its factory and material', () => {
    expect(nodeTierSummary(testBikeBundle, 'frame')).toEqual({ cited: 3, probable: 1 });
  });

  it('counts only its own claims for a node with nothing upstream', () => {
    expect(nodeTierSummary(testBikeBundle, 'material_aluminium')).toEqual({
      cited: 0,
      probable: 1,
    });
    expect(nodeTierSummary(testBikeBundle, 'frame_plant')).toEqual({ cited: 1, probable: 0 });
  });

  it('counts a claim once when several nodes in the chain list it', () => {
    const bundle = withBundle({
      nodes: testBikeBundle.nodes.map((node) =>
        node.id === 'bike'
          ? { ...node, claim_ids: [...node.claim_ids, 'c-frame-spec', 'c-material-industry'] }
          : node,
      ),
    });
    expect(nodeTierSummary(bundle, 'bike')).toEqual({ cited: 5, probable: 2 });
  });

  it('skips unknown claim ids and returns zeros for an unknown node', () => {
    const bundle = withBundle({
      nodes: testBikeBundle.nodes.map((node) =>
        node.id === 'frame' ? { ...node, claim_ids: ['c-unknown', 'c-frame-spec'] } : node,
      ),
    });
    expect(nodeTierSummary(bundle, 'frame')).toEqual({ cited: 2, probable: 1 });
    expect(nodeTierSummary(testBikeBundle, 'nope')).toEqual({ cited: 0, probable: 0 });
  });

  it('counts a probable claim as probable, never as cited', () => {
    const claims: Claim[] = testBikeBundle.claims.map((claim) =>
      claim.id === 'c-frame-spec' ? { ...claim, tier: 'probable' } : claim,
    );
    const bundle = withBundle({ claims });
    expect(nodeTierSummary(bundle, 'frame')).toEqual({ cited: 2, probable: 2 });
  });
});

describe('citation lookups', () => {
  const index = indexBundle(testBikeBundle);
  const brandCitation = testBikeBundle.claims[0]!.citations[0]!;
  const industryCitation = testBikeBundle.claims[5]!.citations[0]!;

  it('finds the source and snapshot a citation points at', () => {
    expect(sourceForCitation(index, brandCitation)?.id).toBe('src-brand');
    expect(snapshotForCitation(index, brandCitation)?.id).toBe('snap-brand');
    expect(sourceForCitation(index, industryCitation)?.kind).toBe('industry_data');
    expect(snapshotForCitation(index, industryCitation)?.id).toBe('snap-industry');
  });

  it('returns undefined for a citation whose ids are not in the bundle', () => {
    const dangling = { ...brandCitation, source_id: 'src-missing', snapshot_id: 'snap-missing' };
    expect(sourceForCitation(index, dangling)).toBeUndefined();
    expect(snapshotForCitation(index, dangling)).toBeUndefined();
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
