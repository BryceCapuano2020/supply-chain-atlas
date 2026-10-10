import type {
  Bundle,
  BundleNode,
  Claim,
  Edge,
  Place,
  ProcessStep,
  RouteLeg,
  Snapshot,
  Source,
  Tier,
} from '../contract/types';

export interface BundleIndex {
  nodes: Map<string, BundleNode>;
  claims: Map<string, Claim>;
  sources: Map<string, Source>;
  snapshots: Map<string, Snapshot>;
  places: Map<string, Place>;
}

export type ChainGroups = Record<1 | 2 | 3, BundleNode[]>;

export interface TierCounts {
  cited: number;
  probable: number;
}

function byId<T extends { id: string }>(items: readonly T[]): Map<string, T> {
  return new Map(items.map((item) => [item.id, item]));
}

export function indexBundle(bundle: Bundle): BundleIndex {
  return {
    nodes: byId(bundle.nodes),
    claims: byId(bundle.claims),
    sources: byId(bundle.sources),
    snapshots: byId(bundle.snapshots),
    places: byId(bundle.places),
  };
}

/**
 * An edge is `probable` only when it has claims and every one of them is probable.
 * Anything else (mixed, unknown claim ids, or no claims) is `cited`, so a line is never
 * drawn as industry-typical without positive evidence.
 */
export function edgeTier(edge: Edge, claimsById: ReadonlyMap<string, Claim>): Tier {
  if (edge.claim_ids.length === 0) {
    return 'cited';
  }
  const allProbable = edge.claim_ids.every((id) => claimsById.get(id)?.tier === 'probable');
  return allProbable ? 'probable' : 'cited';
}

function resolve<T>(ids: readonly string[], lookup: ReadonlyMap<string, T>): T[] {
  const found: T[] = [];
  for (const id of ids) {
    const item = lookup.get(id);
    if (item !== undefined) {
      found.push(item);
    }
  }
  return found;
}

export function claimsForNode(bundle: Bundle, nodeId: string): Claim[] {
  const index = indexBundle(bundle);
  const node = index.nodes.get(nodeId);
  return node ? resolve(node.claim_ids, index.claims) : [];
}

export function placesForNode(bundle: Bundle, nodeId: string): Place[] {
  return bundle.places.filter((place) => place.node_ids.includes(nodeId));
}

export function routesForNode(bundle: Bundle, nodeId: string): RouteLeg[] {
  return bundle.routes.filter((route) => route.node_ids.includes(nodeId));
}

export function processesForNode(bundle: Bundle, nodeId: string): ProcessStep[] {
  return bundle.processes
    .filter((step) => step.node_id === nodeId)
    .sort((a, b) => a.order - b.order);
}

/**
 * Upstream nodes reachable from `nodeId`, following edges backwards.
 * An edge reads as "source supplies target", so the upstream of X is every source of an edge
 * whose target is X, then recursively. Nodes are returned once each, grouped by chain_tier.
 * Nodes with tier 0 (finished product) or null (actors) are reached but not grouped.
 */
export function chainForNode(bundle: Bundle, nodeId: string): ChainGroups {
  const index = indexBundle(bundle);
  const groups: ChainGroups = { 1: [], 2: [], 3: [] };
  const visited = new Set<string>([nodeId]);
  const queue = [nodeId];

  for (const current of queue) {
    for (const edge of bundle.edges) {
      if (edge.target !== current || visited.has(edge.source)) {
        continue;
      }
      visited.add(edge.source);
      queue.push(edge.source);
      const node = index.nodes.get(edge.source);
      if (node && (node.chain_tier === 1 || node.chain_tier === 2 || node.chain_tier === 3)) {
        groups[node.chain_tier].push(node);
      }
    }
  }
  return groups;
}

export function tierCounts(bundle: Bundle): TierCounts {
  const counts: TierCounts = { cited: 0, probable: 0 };
  for (const claim of bundle.claims) {
    counts[claim.tier] += 1;
  }
  return counts;
}
