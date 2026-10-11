import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { parseBundle } from '../contract/schema';

import { chainTree, type ChainTree } from './chain';
import { leadClaims } from './claims';
import { makerSites, supplyChainFor } from './supply';

import type { Bundle } from '../contract/types';

// The shipped item's bundle, read from the repository. Every expectation is worked out from the supply chain
// and the edges of each hero part, so the checks hold for whatever the study holds, and fail only if the tree
// stops matching its own data.
const bundlePath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../data/products/xlab-rs7/bundle.json',
);
const bundle: Bundle = parseBundle(JSON.parse(readFileSync(bundlePath, 'utf8')) as unknown);

function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('expected a value');
  return value;
}

function idsOf(nodes: readonly { id: string }[]): string[] {
  return nodes.map((node) => node.id).sort();
}

describe('chainTree on the shipped item', () => {
  it('builds a tree for every hero part, rooted at that part', () => {
    for (const hero of bundle.hero_node_ids) {
      expect(must(chainTree(bundle, hero)).node.id).toBe(hero);
    }
  });

  it.each(bundle.hero_node_ids)(
    'draws the upstream of %s: its materials and its makers directly, and each maker with its sites',
    (hero) => {
      const tree = must(chainTree(bundle, hero));
      const chain = supplyChainFor(bundle, hero);
      const direct = tree.children.map((child) => child.node);
      expect(idsOf(direct.filter((node) => node.kind === 'material')), 'materials').toEqual(
        idsOf(chain.materials.filter((node) => directlyFeeds(hero, node.id))),
      );
      const makers = makerSites(bundle, hero);
      for (const { maker, sites } of makers) {
        const branch = must(tree.children.find((child) => child.node.id === maker.id));
        expect(branch.kind, `${maker.id} feeds ${hero} as a maker`).toBe('maker');
        expect(idsOf(branch.children.map((child) => child.node))).toEqual(idsOf(sites));
        for (const site of branch.children) {
          expect(site.kind, `${site.node.id} is a site`).toBe('site');
        }
      }
    },
  );

  it.each(bundle.hero_node_ids)('keeps the manufacturing steps of %s in order', (hero) => {
    const visit = (tree: ChainTree): void => {
      const orders = tree.processes.map((step) => step.order);
      expect(orders).toEqual([...orders].sort((a, b) => a - b));
      tree.children.forEach(visit);
    };
    visit(must(chainTree(bundle, hero)));
  });

  it('is deterministic: two builds give the same tree', () => {
    for (const hero of bundle.hero_node_ids) {
      expect(chainTree(bundle, hero)).toEqual(chainTree(bundle, hero));
    }
  });

  it('gives each hero part lead claims, each about the part or a node in its chain', () => {
    for (const hero of bundle.hero_node_ids) {
      const leads = leadClaims(bundle, hero);
      expect(leads.length).toBeGreaterThan(0);
      const chain = new Set([
        hero,
        ...supplyChainFor(bundle, hero).makers.map((node) => node.id),
        ...supplyChainFor(bundle, hero).materials.map((node) => node.id),
      ]);
      for (const claim of leads) {
        expect(chain.has(claim.subject_id), `${claim.id} is about the chain`).toBe(true);
      }
    }
  });
});

/** Whether an edge joins `source` straight into `target`, as a supply edge. */
function directlyFeeds(target: string, source: string): boolean {
  return bundle.edges.some((edge) => edge.source === source && edge.target === target);
}
