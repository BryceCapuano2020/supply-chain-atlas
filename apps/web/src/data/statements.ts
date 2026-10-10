import { supplyEdges } from './supply';

import type { Bundle, Claim, Tier } from '../contract/types';

/**
 * The claims split into statements about this object and context statements. A statement is about
 * the object when it is not company-context scope and either its subject is in the object's supply
 * chain or a supply edge names it. Every other claim is context: a company profile, a customs record
 * about the same company, a listing for another model. The tiers are not changed by the split.
 * scripts/sync_products.py computes the same counts for catalog.json (statement_counts).
 */
export interface StatementGroups {
  object: Claim[];
  context: Claim[];
}

export interface StatementCounts {
  object: Record<Tier, number>;
  context: Record<Tier, number>;
}

/** The hero parts, the product and every node joined to them by supply edges in either direction. */
function objectNodeIds(bundle: Bundle): Set<string> {
  const neighbours = new Map<string, string[]>();
  for (const edge of supplyEdges(bundle)) {
    neighbours.set(edge.source, [...(neighbours.get(edge.source) ?? []), edge.target]);
    neighbours.set(edge.target, [...(neighbours.get(edge.target) ?? []), edge.source]);
  }
  const seeds = [
    ...bundle.hero_node_ids,
    ...bundle.nodes.filter((node) => node.kind === 'product').map((node) => node.id),
  ];
  const found = new Set(seeds);
  const queue = [...found];
  for (const current of queue) {
    for (const other of neighbours.get(current) ?? []) {
      if (!found.has(other)) {
        found.add(other);
        queue.push(other);
      }
    }
  }
  return found;
}

export function statementGroups(bundle: Bundle): StatementGroups {
  const inObject = objectNodeIds(bundle);
  const supplyClaimIds = new Set(supplyEdges(bundle).flatMap((edge) => edge.claim_ids));
  const groups: StatementGroups = { object: [], context: [] };
  for (const claim of bundle.claims) {
    const aboutObject =
      claim.scope !== 'company_context' &&
      (inObject.has(claim.subject_id) || supplyClaimIds.has(claim.id));
    (aboutObject ? groups.object : groups.context).push(claim);
  }
  return groups;
}

function tally(claims: readonly Claim[]): Record<Tier, number> {
  return {
    cited: claims.filter((claim) => claim.tier === 'cited').length,
    probable: claims.filter((claim) => claim.tier === 'probable').length,
  };
}

/** The cited and probable counts of each group, for the statement counts a page shows. */
export function statementCounts(bundle: Bundle): StatementCounts {
  const groups = statementGroups(bundle);
  return { object: tally(groups.object), context: tally(groups.context) };
}
