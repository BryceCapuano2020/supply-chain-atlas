import { processesForNode } from './processes';
import { indexBundle } from './resolve';

import type { Bundle, BundleNode, Edge, ProcessStep } from '../contract/types';

/** How an upstream node feeds its parent: a maker, a plant it operates, or a material. */
export type ChainKind = 'maker' | 'site' | 'material';

/**
 * One node of a chain diagram. `children` are the upstream nodes, in the order their supply edges
 * appear in the bundle. `viaEdge` is the edge from this node to its parent, and `kind` says how it
 * feeds that parent; both are null at the root. `processes` are this node's manufacturing steps.
 */
export interface ChainTree {
  node: BundleNode;
  tier: BundleNode['chain_tier'];
  viaEdge: Edge | null;
  kind: ChainKind | null;
  children: ChainTree[];
  processes: ProcessStep[];
}

/** The relationships a chain diagram walks. Brand, customs and sale links are not supply (E3). */
const CHAIN_RELATIONSHIPS: ReadonlySet<string> = new Set([
  'makes',
  'supplies',
  'operates_site',
  'material_for',
]);

function kindOf(source: BundleNode): ChainKind | null {
  switch (source.kind) {
    case 'actor':
      return 'maker';
    case 'facility':
      return 'site';
    case 'material':
      return 'material';
    default:
      return null;
  }
}

/**
 * The supply chain of one node as a tree, upstream from it. Makers and their plants form one branch
 * kind, materials another, each child carrying its `kind`. A node already on the path from the root
 * is not expanded again, so a cycle cannot loop. Returns null when the node is not in the bundle.
 */
export function chainTree(bundle: Bundle, nodeId: string): ChainTree | null {
  const nodes = indexBundle(bundle).nodes;
  const root = nodes.get(nodeId);
  if (root === undefined) {
    return null;
  }
  const edges = bundle.edges.filter(
    (edge) => CHAIN_RELATIONSHIPS.has(edge.relationship) && edge.source !== edge.target,
  );

  const build = (
    node: BundleNode,
    viaEdge: Edge | null,
    kind: ChainKind | null,
    path: ReadonlySet<string>,
  ): ChainTree => {
    const onPath = new Set(path).add(node.id);
    const children: ChainTree[] = [];
    for (const edge of edges) {
      if (edge.target !== node.id || onPath.has(edge.source)) {
        continue;
      }
      const source = nodes.get(edge.source);
      const childKind = source === undefined ? null : kindOf(source);
      if (source !== undefined && childKind !== null) {
        children.push(build(source, edge, childKind, onPath));
      }
    }
    return {
      node,
      tier: node.chain_tier,
      viaEdge,
      kind,
      children,
      processes: processesForNode(bundle, node.id),
    };
  };

  return build(root, null, null, new Set());
}
