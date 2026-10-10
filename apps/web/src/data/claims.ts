import { indexBundle, resolve, unique } from './resolve';
import { upstreamIds } from './supply';

import type { Bundle, BundleNode, Claim } from '../contract/types';

/** Predicates that best describe a component in one short line, most informative first. */
const HEADLINE_PREDICATES = [
  'listed_model',
  'model',
  'material',
  'listed_material',
  'listed_variant',
];

/** The claim whose value best describes a node. Predicates are preferred, then the first claim. */
export function headlineClaim(
  node: BundleNode,
  claims: ReadonlyMap<string, Claim>,
): Claim | undefined {
  const own = resolve(node.claim_ids, claims);
  for (const predicate of HEADLINE_PREDICATES) {
    const match = own.find((claim) => claim.predicate === predicate);
    if (match !== undefined) {
      return match;
    }
  }
  return own[0];
}

/**
 * Claim ids behind a node and its upstream chain, as the parts index counts them: the node's own
 * claims first, then the claims of every node upstream, then the claims of every edge that joins
 * two nodes of the chain. Context edges count here (see `upstreamIds`, evidence mode).
 */
export function chainClaimIds(bundle: Bundle, nodeId: string): string[] {
  const index = indexBundle(bundle);
  const chain = [nodeId, ...upstreamIds(bundle, nodeId, { evidence: true })];
  const members = new Set(chain);
  const ids = chain.flatMap((id) => index.nodes.get(id)?.claim_ids ?? []);
  for (const edge of bundle.edges) {
    if (members.has(edge.source) && members.has(edge.target)) {
      ids.push(...edge.claim_ids);
    }
  }
  return unique(ids);
}
