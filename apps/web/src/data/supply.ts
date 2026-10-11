import { indexBundle } from './resolve';

import type { Bundle, BundleNode, Edge } from '../contract/types';

/** Relationships ending in these suffixes describe context about a company, not a supply link (E3). */
const CONTEXT_SUFFIXES = ['_context', '_context_only'] as const;

/** A company operates a plant. Candidate sites use this relationship (E1). */
export const SITE_RELATIONSHIP = 'operates_site';

/** A company's name is on a part's listing, with no maker link: a brand, not a source of supply (E3). */
export const BRAND_RELATIONSHIP = 'brand_context';

export function isContextRelationship(relationship: string): boolean {
  return CONTEXT_SUFFIXES.some((suffix) => relationship.endsWith(suffix));
}

/**
 * Edges that carry supply: context-only edges and self-loops are left out. An edge reads as
 * "source supplies target", so `source` is upstream and `target` downstream (decision D5).
 */
export function supplyEdges(bundle: Bundle): Edge[] {
  return bundle.edges.filter(
    (edge) => !isContextRelationship(edge.relationship) && edge.source !== edge.target,
  );
}

/**
 * Ids of every node upstream of `nodeId`, nearest first, each once. The walk runs backwards through
 * supply edges, through actors too. It never expands through a chain_tier 0 node (a finished
 * product) other than the start node, so a product wired in the wrong direction cannot pull in its
 * siblings (C13). Context edges are not supply (E3), so they never extend the walk. The start node
 * is never included, even on a cycle.
 */
export function upstreamIds(bundle: Bundle, nodeId: string): string[] {
  const index = indexBundle(bundle);
  const edges = supplyEdges(bundle);
  const visited = new Set<string>([nodeId]);
  const found: string[] = [];
  const queue = [nodeId];

  for (const current of queue) {
    if (current !== nodeId && index.nodes.get(current)?.chain_tier === 0) {
      continue;
    }
    for (const edge of edges) {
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

/** The makers, candidate sites and materials behind one node. */
export interface SupplyChain {
  /** Upstream actors and tier-2 nodes: who makes the part. */
  makers: BundleNode[];
  /** Plants that a maker operates. No source says which one made the part (E1). */
  sites: BundleNode[];
  /** Upstream tier-3 nodes: what the part is made from, and where that is made. */
  materials: BundleNode[];
}

/**
 * Facilities linked to any of the given makers by an `operates_site` edge, in either direction.
 * Facilities in `exclude` are left out, and each facility appears once.
 */
export function candidateSites(
  bundle: Bundle,
  makerIds: readonly string[],
  exclude: ReadonlySet<string>,
): BundleNode[] {
  const makers = new Set(makerIds);
  const nodes = indexBundle(bundle).nodes;
  const found: BundleNode[] = [];
  const seen = new Set<string>();

  for (const edge of bundle.edges) {
    if (edge.relationship !== SITE_RELATIONSHIP) {
      continue;
    }
    const pair = makers.has(edge.source)
      ? edge.target
      : makers.has(edge.target)
        ? edge.source
        : null;
    if (pair === null || exclude.has(pair) || seen.has(pair)) {
      continue;
    }
    const node = nodes.get(pair);
    if (node?.kind === 'facility') {
      seen.add(pair);
      found.push(node);
    }
  }
  return found;
}

/** The makers, candidate sites and materials behind one node, in the order the atlas reads them. */
export function supplyChainFor(bundle: Bundle, nodeId: string): SupplyChain {
  const nodes = indexBundle(bundle).nodes;
  const upstream = upstreamIds(bundle, nodeId).flatMap((id) => {
    const node = nodes.get(id);
    return node ? [node] : [];
  });

  const actorIds = upstream.filter((node) => node.kind === 'actor').map((node) => node.id);
  // A plant a maker operates reaches the part only through its company, unless a source names the
  // plant itself as a supplier. Such a plant is a candidate site (E1), listed under its maker.
  const directSuppliers = new Set(
    supplyEdges(bundle)
      .filter((edge) => edge.relationship !== SITE_RELATIONSHIP)
      .map((edge) => edge.source),
  );
  const siteIds = new Set(
    candidateSites(bundle, actorIds, new Set())
      .map((node) => node.id)
      .filter((id) => !directSuppliers.has(id)),
  );
  const makers = upstream.filter(
    (node) => (node.kind === 'actor' || node.chain_tier === 2) && !siteIds.has(node.id),
  );
  // A candidate site is a maker's plant, not a material: it is listed under its maker only (E1).
  const materials = upstream.filter(
    (node) => node.chain_tier === 3 && node.kind !== 'actor' && !siteIds.has(node.id),
  );
  const sites = candidateSites(
    bundle,
    makers.filter((node) => node.kind === 'actor').map((node) => node.id),
    new Set([nodeId, ...makers.map((node) => node.id), ...materials.map((node) => node.id)]),
  );

  return { makers, sites, materials };
}

/**
 * The makers of one node that operate candidate sites, with those sites (E1). A maker with no site
 * is left out. The site list excludes the node itself and the other makers.
 */
export function makerSites(
  bundle: Bundle,
  nodeId: string,
): { maker: BundleNode; sites: BundleNode[] }[] {
  const chain = supplyChainFor(bundle, nodeId);
  const exclude = new Set([nodeId, ...chain.makers.map((maker) => maker.id)]);
  return chain.makers
    .filter((maker) => maker.kind === 'actor')
    .map((maker) => ({ maker, sites: candidateSites(bundle, [maker.id], exclude) }))
    .filter((entry) => entry.sites.length > 0);
}

/**
 * The companies whose brand is named on a part's listing, when no source names them as its maker. Each is an
 * actor with a `brand_context` edge into the part. A brand is not a maker, so it is never a link in the chain.
 */
export function brandsNamedFor(bundle: Bundle, nodeId: string): BundleNode[] {
  const nodes = indexBundle(bundle).nodes;
  const seen = new Set<string>();
  const found: BundleNode[] = [];
  for (const edge of bundle.edges) {
    const node =
      edge.relationship === BRAND_RELATIONSHIP && edge.target === nodeId
        ? nodes.get(edge.source)
        : undefined;
    if (node?.kind === 'actor' && !seen.has(node.id)) {
      seen.add(node.id);
      found.push(node);
    }
  }
  return found;
}
