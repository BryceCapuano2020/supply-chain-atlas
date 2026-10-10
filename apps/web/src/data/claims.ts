import { indexBundle, resolve, unique } from './resolve';
import { supplyEdges, upstreamIds } from './supply';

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
 * Claim ids behind a node and its supply chain, as the parts index counts them: the node's own
 * claims first, then the claims of every node upstream, then the claims of every supply edge that
 * joins two nodes of the chain. Context edges are not supply (E3), so their claims are left out.
 */
export function chainClaimIds(bundle: Bundle, nodeId: string): string[] {
  const index = indexBundle(bundle);
  const chain = [nodeId, ...upstreamIds(bundle, nodeId)];
  const members = new Set(chain);
  const ids = chain.flatMap((id) => index.nodes.get(id)?.claim_ids ?? []);
  for (const edge of supplyEdges(bundle)) {
    if (members.has(edge.source) && members.has(edge.target)) {
      ids.push(...edge.claim_ids);
    }
  }
  return unique(ids);
}

/**
 * The claims that say the first things about a node, in the editor's order: its lead claims
 * (schema 2.1), resolved, with repeats and unknown ids dropped. A node without a resolvable lead
 * claim falls back to its headline claim, or to nothing when it has no claims.
 */
export function leadClaims(bundle: Bundle, nodeId: string): Claim[] {
  const index = indexBundle(bundle);
  const node = index.nodes.get(nodeId);
  if (node === undefined) {
    return [];
  }
  const leads = resolve(unique(node.lead_claim_ids ?? []), index.claims);
  if (leads.length > 0) {
    return leads;
  }
  const headline = headlineClaim(node, index.claims);
  return headline === undefined ? [] : [headline];
}
