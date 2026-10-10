import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';
import { testKettleBundle } from '../test/fixtures/kettle';
import { makeBundle } from '../test/helpers';

import { leadClaims } from './claims';

const ids = (bundle: Parameters<typeof leadClaims>[0], nodeId: string): string[] =>
  leadClaims(bundle, nodeId).map((claim) => claim.id);

describe('leadClaims', () => {
  it('returns the lead claims in their listed order, for the kettle heating element', () => {
    expect(ids(testKettleBundle, 'heating_element')).toEqual([
      'element-listed',
      'element-maker-claim',
      'element-process-claim',
    ]);
  });

  it('returns the lead claims of the bike fixture', () => {
    expect(ids(testBikeBundle, 'frame')).toEqual(['c-frame-spec']);
  });

  it('drops unknown and repeated ids, and keeps the first occurrence', () => {
    const bundle = makeBundle({
      nodes: testBikeBundle.nodes.map((node) =>
        node.id === 'frame'
          ? { ...node, lead_claim_ids: ['no-such-claim', 'c-frame-ship', 'c-frame-ship'] }
          : node,
      ),
    });
    expect(ids(bundle, 'frame')).toEqual(['c-frame-ship']);
  });

  it('falls back to the headline claim when a node has no lead claim', () => {
    const bundle = makeBundle({
      nodes: testBikeBundle.nodes.map((node) =>
        node.id === 'frame' ? { ...node, lead_claim_ids: [] } : node,
      ),
    });
    expect(ids(bundle, 'frame')).toEqual(['c-frame-spec']);
  });

  it('falls back to the headline claim when every lead id is unknown', () => {
    const bundle = makeBundle({
      nodes: testBikeBundle.nodes.map((node) =>
        node.id === 'frame' ? { ...node, lead_claim_ids: ['missing'] } : node,
      ),
    });
    expect(ids(bundle, 'frame')).toEqual(['c-frame-spec']);
  });

  it('returns nothing for a node with no claims and no leads, or for an unknown node', () => {
    const bundle = makeBundle({
      nodes: testBikeBundle.nodes.map((node) =>
        node.id === 'frame' ? { ...node, claim_ids: [], lead_claim_ids: undefined } : node,
      ),
    });
    expect(ids(bundle, 'frame')).toEqual([]);
    expect(ids(testBikeBundle, 'not-a-node')).toEqual([]);
  });
});
