import { chainTree } from './chain';
import { indexBundle } from './resolve';

import type { Bundle } from '../contract/types';

export interface ResearchCoverage {
  factory: 'Confirmed' | 'Unconfirmed' | 'Not researched';
  materials: 'Specified' | 'General context' | 'Not recorded' | 'Not researched';
}

/** Only quoted product or owner-unit relationship evidence establishes specific coverage. */
export function coverageFor(bundle: Bundle, nodeId: string): ResearchCoverage {
  const { claims } = indexBundle(bundle);
  const children = chainTree(bundle, nodeId)?.children ?? [];
  const specific = (ids: readonly string[]) =>
    ids.some((id) => {
      const claim = claims.get(id);
      return (
        claim?.tier === 'cited' &&
        (claim.scope === 'published_build' || claim.scope === 'owner_unit')
      );
    });
  const sites = children.filter((child) => child.kind === 'site');
  const materials = children.filter((child) => child.kind === 'material');
  return {
    factory: sites.some((child) => specific(child.viaEdge?.claim_ids ?? []))
      ? 'Confirmed'
      : bundle.hero_node_ids.includes(nodeId)
        ? 'Unconfirmed'
        : 'Not researched',
    materials: materials.some((child) => specific(child.viaEdge?.claim_ids ?? []))
      ? 'Specified'
      : materials.length > 0
        ? 'General context'
        : bundle.hero_node_ids.includes(nodeId)
          ? 'Not recorded'
          : 'Not researched',
  };
}
