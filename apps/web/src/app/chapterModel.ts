import type { Bundle, BundleNode, Claim, Place, Tier } from '../contract/types';
import { conflictPairs, headlineClaim, type ConflictPair } from '../features/evidence';
import {
  candidateSites,
  kmFromPurchase,
  makerSites,
  placeRole,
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
  /** The place the row is drawn at, and its straight-line distance from the shop in km. */
  place?: Place;
  km?: number | null;
  /** A context row is a record about the company, not a place where this part was made. */
  context?: boolean;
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
  /** Conflicts between statements about this part or its chain. */
  conflicts: ConflictPair[];
}

/** One hero part in the overview: its maker, sites, materials and open questions. */
export interface OverviewRow {
  node: BundleNode;
  makers: string[];
  sites: number;
  materials: number;
  openQuestions: number;
  claimIds: string[];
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

/** The most precise place that names a node. Ties keep bundle order. */
export function primaryPlace(bundle: Bundle, nodeId: string): Place | undefined {
  const rank: Record<string, number> = { site: 0, city: 1, region: 2, country: 3 };
  return bundle.places
    .filter((place) => place.node_ids.includes(nodeId))
    .sort((a, b) => (rank[a.precision] ?? 4) - (rank[b.precision] ?? 4))[0];
}

/** A row for a node at its primary place: country, place, distance and whether it is context. */
function rowFor(bundle: Bundle, node: BundleNode, tier: Tier, claimIds: string[]): ChapterRow {
  const place = primaryPlace(bundle, node.id);
  return {
    node,
    tier,
    claimIds,
    country: countryOf(bundle, node.id),
    place,
    km: place === undefined ? null : kmFromPurchase(bundle, place),
    context: place !== undefined && placeRole(bundle, place) === 'context',
  };
}

/**
 * Everything the chapter for one part shows: its headline claim, the makers upstream with the
 * candidate sites each one operates, the materials, and the conflicts between sources about the
 * part. Null when the node is not in the bundle.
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
      return rowFor(bundle, site, claimsTier(siteClaimIds, claims), siteClaimIds);
    });
    return { ...rowFor(bundle, maker, claimsTier(claimIds, claims), claimIds), sites };
  });
  const materials = chain.materials.map((material) =>
    rowFor(bundle, material, claimsTier(material.claim_ids, claims), material.claim_ids),
  );
  const claimIds = unique([
    ...node.claim_ids,
    ...makers.flatMap((row) => [...row.claimIds, ...row.sites.flatMap((site) => site.claimIds)]),
    ...materials.flatMap((row) => row.claimIds),
  ]);
  const chainIds = new Set([
    nodeId,
    ...makers.flatMap((row) => [row.node.id, ...row.sites.map((site) => site.node.id)]),
    ...materials.map((row) => row.node.id),
  ]);
  return {
    node,
    headline: headlineClaim(node, claims),
    claimIds,
    makers,
    materials,
    conflicts: conflictPairs(bundle, chainIds),
  };
}

/** The hero parts, each with the maker names, site, material and open-question counts. */
export function overviewRows(bundle: Bundle): OverviewRow[] {
  const claims = new Map(bundle.claims.map((claim) => [claim.id, claim]));
  return bundle.hero_node_ids.flatMap((id) => {
    const node = bundle.nodes.find((candidate) => candidate.id === id);
    if (node === undefined) {
      return [];
    }
    const chain = supplyChainFor(bundle, id);
    const sites = makerSites(bundle, id).reduce((total, entry) => total + entry.sites.length, 0);
    const scope = new Set([
      id,
      ...chain.makers.map((m) => m.id),
      ...chain.materials.map((m) => m.id),
    ]);
    return [
      {
        node,
        makers: chain.makers.filter((maker) => maker.kind === 'actor').map((maker) => maker.label),
        sites,
        materials: chain.materials.length,
        openQuestions: bundle.gaps.filter((gap) =>
          gap.node_ids.some((gapNode) => scope.has(gapNode)),
        ).length,
        claimIds: unique([
          ...node.claim_ids,
          ...chain.materials.flatMap((m) => m.claim_ids),
        ]).filter((claimId) => claims.has(claimId)),
      },
    ];
  });
}
