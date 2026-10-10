import type { Bundle, BundleNode, Claim, Tier } from '../contract/types';
import { headlineClaim } from '../features/evidence';
import {
  candidateSites,
  SITE_RELATIONSHIP,
  supplyChainFor,
  supplyEdges,
} from '../features/journey';
import { claimsTier } from './facts';

export interface ChapterRow {
  node: BundleNode;
  tier: Tier;
  claimIds: string[];
  /** ISO country code of the place the row is in, when the bundle places it. */
  country?: string;
}

/** A maker, with the candidate sites it operates. No source says which site made this part (E1). */
export interface ChapterMaker extends ChapterRow {
  sites: ChapterRow[];
}

export interface ChapterModel {
  node: BundleNode;
  headline: Claim | undefined;
  claimIds: string[];
  makers: ChapterMaker[];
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

/** The country of the first place that names a node, if the bundle places it. */
export function countryOf(bundle: Bundle, nodeId: string): string | undefined {
  return bundle.places.find((place) => place.node_ids.includes(nodeId))?.country;
}

/**
 * Everything the chapter for one part shows: its headline claim, the makers upstream with the
 * candidate sites each one operates, and the materials. Null when the node is not in the bundle.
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
  const exclude = new Set([nodeId, ...chain.makers.map((maker) => maker.id)]);
  const makers = chain.makers.map((maker) => {
    const claimIds = makerEvidence(bundle, maker, nodeId);
    const sites = candidateSites(bundle, [maker.id], exclude).map((site) => {
      const siteClaimIds = siteEvidence(bundle, site);
      return {
        node: site,
        tier: claimsTier(siteClaimIds, claims),
        claimIds: siteClaimIds,
        country: countryOf(bundle, site.id),
      };
    });
    return { node: maker, tier: claimsTier(claimIds, claims), claimIds, sites };
  });
  const materials = chain.materials.map((material) => {
    const claimIds = material.claim_ids;
    return {
      node: material,
      tier: claimsTier(claimIds, claims),
      claimIds,
      country: countryOf(bundle, material.id),
    };
  });
  const claimIds = unique([
    ...node.claim_ids,
    ...makers.flatMap((row) => [...row.claimIds, ...row.sites.flatMap((site) => site.claimIds)]),
    ...materials.flatMap((row) => row.claimIds),
  ]);
  return {
    node,
    headline: headlineClaim(node, claims),
    claimIds,
    makers,
    materials,
  };
}
