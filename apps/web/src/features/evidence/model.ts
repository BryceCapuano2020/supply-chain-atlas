import type {
  Bundle,
  BundleNode,
  Claim,
  Place,
  ProcessStep,
  Snapshot,
  Source,
  Tier,
} from '../../contract/types';

export interface EvidenceIndex {
  claims: Map<string, Claim>;
  sources: Map<string, Source>;
  snapshots: Map<string, Snapshot>;
  nodes: Map<string, BundleNode>;
  places: Map<string, Place>;
}

export interface TierCount {
  cited: number;
  probable: number;
}

/** Predicates that best describe a component in one short line, most informative first. */
const HEADLINE_PREDICATES = [
  'listed_model',
  'model',
  'material',
  'listed_material',
  'listed_variant',
];

function byId<T extends { id: string }>(items: readonly T[]): Map<string, T> {
  return new Map(items.map((item) => [item.id, item]));
}

export function indexEvidence(bundle: Bundle): EvidenceIndex {
  return {
    claims: byId(bundle.claims),
    sources: byId(bundle.sources),
    snapshots: byId(bundle.snapshots),
    nodes: byId(bundle.nodes),
    places: byId(bundle.places),
  };
}

/** Resolves ids in order, dropping duplicates and unknown ids. */
export function resolveClaims(ids: readonly string[], claims: ReadonlyMap<string, Claim>): Claim[] {
  const seen = new Set<string>();
  const found: Claim[] = [];
  for (const id of ids) {
    const claim = claims.get(id);
    if (claim !== undefined && !seen.has(id)) {
      seen.add(id);
      found.push(claim);
    }
  }
  return found;
}

export function countTiers(claims: readonly Claim[]): TierCount {
  const count: TierCount = { cited: 0, probable: 0 };
  for (const claim of claims) {
    if (claim.tier === 'probable') {
      count.probable += 1;
    } else {
      count.cited += 1;
    }
  }
  return count;
}

export function partitionByTier(claims: readonly Claim[]): Record<Tier, Claim[]> {
  return {
    cited: claims.filter((claim) => claim.tier === 'cited'),
    probable: claims.filter((claim) => claim.tier === 'probable'),
  };
}

/** The node plus every node upstream of it, following edges backwards (source supplies target). */
function chainNodeIds(bundle: Bundle, nodeId: string): Set<string> {
  const ids = new Set<string>([nodeId]);
  const queue = [nodeId];
  for (const current of queue) {
    for (const edge of bundle.edges) {
      if (edge.target === current && !ids.has(edge.source)) {
        ids.add(edge.source);
        queue.push(edge.source);
      }
    }
  }
  return ids;
}

/**
 * Claim ids behind a node and its upstream chain: the claims of every node in the chain,
 * then the claims of the edges that link nodes inside the chain. The node's own claims come first.
 */
export function chainClaimIds(bundle: Bundle, nodeId: string): string[] {
  const nodes = chainNodeIds(bundle, nodeId);
  const nodeById = byId(bundle.nodes);
  const ordered = [nodeId, ...[...nodes].filter((id) => id !== nodeId)];
  const ids: string[] = [];
  for (const id of ordered) {
    ids.push(...(nodeById.get(id)?.claim_ids ?? []));
  }
  for (const edge of bundle.edges) {
    if (nodes.has(edge.source) && nodes.has(edge.target)) {
      ids.push(...edge.claim_ids);
    }
  }
  return [...new Set(ids)];
}

/** The claim whose value best describes a component. Predicates are preferred, then the first claim. */
export function headlineClaim(
  node: BundleNode,
  claims: ReadonlyMap<string, Claim>,
): Claim | undefined {
  const own = resolveClaims(node.claim_ids, claims);
  for (const predicate of HEADLINE_PREDICATES) {
    const match = own.find((claim) => claim.predicate === predicate);
    if (match !== undefined) {
      return match;
    }
  }
  return own[0];
}

/**
 * A step is probable when any of its claims is probable. A step with no resolvable claim
 * is probable too, so nothing is shown as cited without evidence (same rule as edges).
 */
export function stepTier(claims: readonly Claim[]): Tier {
  if (claims.length === 0 || claims.some((claim) => claim.tier === 'probable')) {
    return 'probable';
  }
  return 'cited';
}

export function stepsForNode(bundle: Bundle, nodeId: string): ProcessStep[] {
  return bundle.processes
    .filter((step) => step.node_id === nodeId)
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

/** Returns the URL only when it is an http or https link, so bundle data cannot inject a script URL. */
export function safeHref(url: string | null | undefined): string | null {
  if (!url) {
    return null;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}

export function shortHash(sha256: string): string {
  return `${sha256.slice(0, 12)}…`;
}

export function padNumber(value: number): string {
  return String(value).padStart(2, '0');
}
