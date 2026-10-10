import type { Bundle, BundleNode, Claim, Tier } from '../contract/types';
import { headlineClaim } from '../features/evidence';
import { SITE_RELATIONSHIP, supplyChainFor, supplyEdges } from '../features/journey';
import { claimsTier } from './facts';

export interface ChapterRow {
  node: BundleNode;
  tier: Tier;
  claimIds: string[];
}

export interface ChapterModel {
  node: BundleNode;
  headline: Claim | undefined;
  claimIds: string[];
  makers: ChapterRow[];
  sites: ChapterRow[];
  materials: ChapterRow[];
}

function unique(ids: readonly string[]): string[] {
  return [...new Set(ids)];
}

/** Claims on a maker, plus the claims of the supply edges that join it to the part. */
function makerEvidence(bundle: Bundle, maker: BundleNode, partId: string): string[] {
  const joining = supplyEdges(bundle).filter(
    (edge) =>
      (edge.source === maker.id && edge.target === partId) ||
      (edge.target === maker.id && edge.source === partId),
  );
  return unique([...maker.claim_ids, ...joining.flatMap((edge) => edge.claim_ids)]);
}

/** Claims on a site, plus the claims of the `operates_site` edges that name it. */
function siteEvidence(bundle: Bundle, site: BundleNode): string[] {
  const siteEdges = bundle.edges.filter(
    (edge) =>
      edge.relationship === SITE_RELATIONSHIP &&
      (edge.source === site.id || edge.target === site.id),
  );
  return unique([...site.claim_ids, ...siteEdges.flatMap((edge) => edge.claim_ids)]);
}

/**
 * Everything the chapter for one part shows: its headline claim, the makers upstream, the candidate
 * sites of those makers, and the materials. Null when the node is not in the bundle.
 */
export function buildChapter(
  bundle: Bundle,
  nodeId: string,
  claims: ReadonlyMap<string, Claim>,
): ChapterModel | null {
  const node = bundle.nodes.find((candidate) => candidate.id === nodeId);
  if (node === undefined) {
    return null;
  }
  const chain = supplyChainFor(bundle, nodeId);
  const makers = chain.makers.map((maker) => {
    const claimIds = makerEvidence(bundle, maker, nodeId);
    return { node: maker, tier: claimsTier(claimIds, claims), claimIds };
  });
  const sites = chain.sites.map((site) => {
    const claimIds = siteEvidence(bundle, site);
    return { node: site, tier: claimsTier(claimIds, claims), claimIds };
  });
  const materials = chain.materials.map((material) => {
    const claimIds = material.claim_ids;
    return { node: material, tier: claimsTier(claimIds, claims), claimIds };
  });
  const claimIds = unique([
    ...node.claim_ids,
    ...makers.flatMap((row) => row.claimIds),
    ...sites.flatMap((row) => row.claimIds),
    ...materials.flatMap((row) => row.claimIds),
  ]);
  return {
    node,
    headline: headlineClaim(node, claims),
    claimIds,
    makers,
    sites,
    materials,
  };
}
