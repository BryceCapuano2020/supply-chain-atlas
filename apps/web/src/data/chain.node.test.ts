import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { parseBundle } from '../contract/schema';

import { chainTree, type ChainKind, type ChainTree } from './chain';
import { leadClaims } from './claims';

import type { Bundle } from '../contract/types';

// The first item's bundle, read from the repository. Every hero part of the shipped data must be
// drawable, so these checks fail if the chain or the lead claims stop matching the data.
const bundlePath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../data/products/xlab-rs7/bundle.json',
);
const bundle: Bundle = parseBundle(JSON.parse(readFileSync(bundlePath, 'utf8')) as unknown);

function childrenOf(tree: ChainTree): { id: string; kind: ChainKind | null }[] {
  return tree.children.map((child) => ({ id: child.node.id, kind: child.kind }));
}

function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('expected a value');
  return value;
}

describe('chainTree on the shipped item', () => {
  it('builds a tree for every hero part, rooted at that part', () => {
    for (const hero of bundle.hero_node_ids) {
      expect(must(chainTree(bundle, hero)).node.id).toBe(hero);
    }
  });

  it('draws the frame with its fibre, carried three levels deep, and its named maker and plant', () => {
    const frame = must(chainTree(bundle, 'frame'));
    expect(childrenOf(frame)).toEqual([
      { id: 'frm-carbon-fibre', kind: 'material' },
      { id: 'xds', kind: 'maker' },
    ]);
    const fibre = must(frame.children[0]);
    expect(childrenOf(fibre)).toEqual([{ id: 'frm-pan-precursor', kind: 'material' }]);
    expect(childrenOf(must(fibre.children[0]))).toEqual([
      { id: 'frm-acrylonitrile', kind: 'material' },
    ]);
    expect(childrenOf(must(frame.children[1]))).toEqual([
      { id: 'frm-xds-guangming', kind: 'site' },
    ]);
  });

  it('draws the derailleur maker with its seven plants, which are candidate sites only', () => {
    const derailleur = must(chainTree(bundle, 'rear_derailleur'));
    const maker = must(derailleur.children.find((child) => child.kind === 'maker'));
    expect(maker.node.id).toBe('shimano');
    const sites = maker.children.filter((child) => child.kind === 'site');
    expect(sites.map((child) => child.node.id)).toEqual([
      'grp-fac-sakai',
      'grp-fac-shimonoseki',
      'grp-fac-singapore',
      'grp-fac-johor',
      'grp-fac-kunshan',
      'grp-fac-tianjin',
      'grp-fac-batangas',
    ]);
  });

  it('draws the derailleur materials on their own branch', () => {
    const derailleur = must(chainTree(bundle, 'rear_derailleur'));
    expect(
      derailleur.children
        .filter((child) => child.kind === 'material')
        .map((child) => child.node.id),
    ).toEqual(['grp-mat-aluminium', 'grp-mat-steel']);
  });

  it('draws the tires as materials only, because no source names their maker', () => {
    const tires = must(chainTree(bundle, 'tires'));
    expect(tires.children.every((child) => child.kind === 'material')).toBe(true);
    expect(tires.children.map((child) => child.node.id)).toEqual([
      'tyr-natural-rubber',
      'tyr-synthetic-rubber',
      'tyr-carbon-black',
      'tyr-nylon-cord',
    ]);
  });

  it('attaches the derailleur steps in order and the tire steps in order', () => {
    expect(must(chainTree(bundle, 'rear_derailleur')).processes.map((step) => step.order)).toEqual([
      1, 2, 3,
    ]);
    expect(must(chainTree(bundle, 'tires')).processes.map((step) => step.id)).toEqual([
      'tyr-proc-mixing',
      'tyr-proc-cord',
      'tyr-proc-building',
      'tyr-proc-curing',
    ]);
  });

  it('is deterministic: two builds give the same tree', () => {
    expect(chainTree(bundle, 'frame')).toEqual(chainTree(bundle, 'frame'));
  });

  it('gives each hero part lead claims that resolve to claims about it or its chain', () => {
    expect(leadClaims(bundle, 'rear_derailleur').map((claim) => claim.id)).toEqual([
      'sb-rear_derailleur',
      'grp-c-rd-manufacturer',
      'grp-c-bm-sakai-products',
    ]);
    for (const hero of bundle.hero_node_ids) {
      expect(leadClaims(bundle, hero).length).toBeGreaterThan(0);
    }
  });
});
