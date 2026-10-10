import { describe, expect, it } from 'vitest';

import { testKettleBundle } from '../test/fixtures/kettle';

import { chainTree, type ChainKind, type ChainTree } from './chain';

import type { Bundle, Edge } from '../contract/types';

function clone(): Bundle {
  return structuredClone(testKettleBundle);
}

/** The child ids and kinds of a tree node, in order. */
function childrenOf(tree: ChainTree): { id: string; kind: ChainKind | null }[] {
  return tree.children.map((child) => ({ id: child.node.id, kind: child.kind }));
}

function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('expected a value');
  return value;
}

function supply(id: string, source: string, target: string, relationship: string): Edge {
  return { id, source, target, relationship, claim_ids: [] };
}

describe('chainTree on the test kettle', () => {
  it('returns null for a node the bundle does not hold', () => {
    expect(chainTree(testKettleBundle, 'no-such-node')).toBeNull();
  });

  it('roots the tree at the node, with its tier and its own processes, and no parent edge', () => {
    const tree = must(chainTree(testKettleBundle, 'heating_element'));
    expect(tree.node.id).toBe('heating_element');
    expect(tree.tier).toBe(1);
    expect(tree.viaEdge).toBeNull();
    expect(tree.kind).toBeNull();
    expect(tree.processes.map((step) => step.id)).toEqual(['ps-coil']);
  });

  it('lists a hero part makers and materials in bundle edge order, with each child kind', () => {
    const tree = must(chainTree(testKettleBundle, 'heating_element'));
    expect(childrenOf(tree)).toEqual([
      { id: 'element_maker', kind: 'maker' },
      { id: 'nichrome', kind: 'material' },
    ]);
  });

  it('carries the edge that joins each child to its parent', () => {
    const tree = must(chainTree(testKettleBundle, 'heating_element'));
    expect(tree.children[0]?.viaEdge?.id).toBe('maker-makes-element');
    expect(tree.children[1]?.viaEdge?.id).toBe('nichrome-into-element');
  });

  it('shows a maker plant as a site under its maker', () => {
    const maker = must(chainTree(testKettleBundle, 'heating_element')).children[0];
    expect(childrenOf(must(maker))).toEqual([{ id: 'element_plant', kind: 'site' }]);
  });

  it('shows a material chain two levels deep, each level a material', () => {
    const nichrome = must(chainTree(testKettleBundle, 'heating_element')).children[1];
    expect(must(nichrome).kind).toBe('material');
    expect(childrenOf(must(nichrome))).toEqual([{ id: 'nickel', kind: 'material' }]);
    expect(childrenOf(must(must(nichrome).children[0]))).toEqual([]);
  });

  it('attaches the manufacturing steps of each node in order', () => {
    const nichrome = must(chainTree(testKettleBundle, 'heating_element')).children[1];
    expect(must(nichrome).processes.map((step) => step.id)).toEqual(['ps-draw-wire']);
  });

  it('gives a hero part with no located place a chain with no place attached to it', () => {
    const body = must(chainTree(testKettleBundle, 'body'));
    expect(childrenOf(body)).toEqual([{ id: 'body_maker', kind: 'maker' }]);
    expect(body.processes.map((step) => step.id)).toEqual(['ps-mould-body']);
    expect(body.processes.every((step) => step.place_id === null)).toBe(true);
  });

  it('returns a product with no supply children, because its parts are not upstream makers', () => {
    const product = must(chainTree(testKettleBundle, 'kettle'));
    expect(product.tier).toBe(0);
    expect(product.children).toEqual([]);
  });
});

describe('chainTree rules', () => {
  it('does not expand a node twice along one path, so a cycle ends', () => {
    const bundle = clone();
    bundle.edges.push(supply('nichrome-into-nickel', 'nichrome', 'nickel', 'material_for'));
    const tree = must(chainTree(bundle, 'heating_element'));
    const nichrome = must(tree.children[1]);
    const nickel = must(nichrome.children[0]);
    expect(nickel.node.id).toBe('nickel');
    expect(nickel.children).toEqual([]);
  });

  it('leaves out sale, brand, customs and part-of links, which are not supply', () => {
    const bundle = clone();
    bundle.edges.push(
      supply('shop-sells', 'element_maker', 'heating_element', 'sells'),
      supply('brand-context', 'body_maker', 'heating_element', 'brand_context'),
      supply('customs-context', 'nickel', 'heating_element', 'customs_context'),
      supply('lid-part-of', 'body', 'heating_element', 'part_of'),
    );
    expect(childrenOf(must(chainTree(bundle, 'heating_element')))).toEqual([
      { id: 'element_maker', kind: 'maker' },
      { id: 'nichrome', kind: 'material' },
    ]);
  });

  it('orders the steps of a node by their order, whatever order the bundle lists them in', () => {
    const bundle = clone();
    bundle.processes.push(
      {
        id: 'ps-late',
        node_id: 'heating_element',
        order: 3,
        title: 'Late step',
        summary: 'Happens last.',
        place_id: null,
        claim_ids: ['element-listed'],
      },
      {
        id: 'ps-middle',
        node_id: 'heating_element',
        order: 2,
        title: 'Middle step',
        summary: 'Happens second.',
        place_id: null,
        claim_ids: ['element-listed'],
      },
    );
    expect(must(chainTree(bundle, 'heating_element')).processes.map((step) => step.id)).toEqual([
      'ps-coil',
      'ps-middle',
      'ps-late',
    ]);
  });
});
