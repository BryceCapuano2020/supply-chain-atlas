import type {
  Bundle,
  BundleNode,
  Citation,
  Claim,
  Edge,
  Gap,
  Illustration,
  IllustrationPart,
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
 * One tier rule for every line (edge or route). A line is `probable` if any of its claims is
 * probable, or if none of its claim ids resolve. It is `cited` only when every resolved claim
 * is cited, so a line is never drawn as solid without positive evidence.
 */
export function lineTier(
  claimIds: readonly string[],
  claimsById: ReadonlyMap<string, Claim>,
): Tier {
  const claims = resolve(claimIds, claimsById);
  if (claims.length === 0 || claims.some((claim) => claim.tier === 'probable')) {
    return 'probable';
  }
  return 'cited';
}

export function edgeTier(edge: Edge, claimsById: ReadonlyMap<string, Claim>): Tier {
  return lineTier(edge.claim_ids, claimsById);
}

export function routeTier(route: RouteLeg, claimsById: ReadonlyMap<string, Claim>): Tier {
  return lineTier(route.claim_ids, claimsById);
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

/** Illustration parts drawn for a node. A node can have several, for example front and rear wheel. */
export function partsForNode(illustration: Illustration, nodeId: string): IllustrationPart[] {
  return illustration.parts.filter((part) => part.node_id === nodeId);
}

export function gapsForNode(bundle: Bundle, nodeId: string): Gap[] {
  return bundle.gaps.filter((gap) => gap.node_ids.includes(nodeId));
}

/** Edges that point into `nodeId`, i.e. its direct suppliers and makers. */
export function upstreamEdges(bundle: Bundle, nodeId: string): Edge[] {
  return bundle.edges.filter((edge) => edge.target === nodeId);
}

/**
 * Ids of every node upstream of `nodeId`, nearest first, each once. An edge reads as
 * "source supplies target", so the upstream of X is every source of an edge whose target is X,
 * then recursively. The start node is never included, even on a cycle.
 */
function upstreamNodeIds(bundle: Bundle, nodeId: string): string[] {
  const visited = new Set<string>([nodeId]);
  const found: string[] = [];
  const queue = [nodeId];

  for (const current of queue) {
    for (const edge of bundle.edges) {
      if (edge.target !== current || visited.has(edge.source)) {
        continue;
      }
      visited.add(edge.source);
      queue.push(edge.source);
      found.push(edge.source);
    }
  }
  return found;
}

/**
 * Upstream nodes reachable from `nodeId`, grouped by chain_tier. Nodes with tier 0 (finished
 * product) or null (actors) are reached but not grouped.
 */
export function chainForNode(bundle: Bundle, nodeId: string): ChainGroups {
  const index = indexBundle(bundle);
  const groups: ChainGroups = { 1: [], 2: [], 3: [] };

  for (const id of upstreamNodeIds(bundle, nodeId)) {
    const node = index.nodes.get(id);
    if (node && (node.chain_tier === 1 || node.chain_tier === 2 || node.chain_tier === 3)) {
      groups[node.chain_tier].push(node);
    }
  }
  return groups;
}

/**
 * Tier counts over the claims of `nodeId` and of every node upstream of it. A claim listed on
 * more than one of those nodes is counted once.
 */
export function nodeTierSummary(bundle: Bundle, nodeId: string): TierCounts {
  const index = indexBundle(bundle);
  const claimIds = new Set<string>();
  for (const id of [nodeId, ...upstreamNodeIds(bundle, nodeId)]) {
    for (const claimId of index.nodes.get(id)?.claim_ids ?? []) {
      claimIds.add(claimId);
    }
  }

  const counts: TierCounts = { cited: 0, probable: 0 };
  for (const claim of resolve([...claimIds], index.claims)) {
    counts[claim.tier] += 1;
  }
  return counts;
}

export function sourceForCitation(index: BundleIndex, citation: Citation): Source | undefined {
  return index.sources.get(citation.source_id);
}

export function snapshotForCitation(index: BundleIndex, citation: Citation): Snapshot | undefined {
  return index.snapshots.get(citation.snapshot_id);
}

export function tierCounts(bundle: Bundle): TierCounts {
  const counts: TierCounts = { cited: 0, probable: 0 };
  for (const claim of bundle.claims) {
    counts[claim.tier] += 1;
  }
  return counts;
}
