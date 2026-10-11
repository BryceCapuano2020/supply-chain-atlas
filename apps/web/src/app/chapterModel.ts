import {
  brandsNamedFor,
  chainTree,
  coverageFor,
  indexBundle,
  kmFromPurchase,
  leadClaims,
  lineTier,
  openQuestionsFor,
  placeRoles,
  primaryPlaceByNode,
  processesForNode,
  purchasePlace,
  unique,
  type ChainTree,
  type ResearchCoverage,
} from '../data';

import { brandShortName } from './sections/parts';

import type {
  Bundle,
  BundleNode,
  Claim,
  ClaimScope,
  Gap,
  Place,
  ProcessStep,
  Tier,
} from '../contract/types';

/** One row of the dossier: a maker, a company site, or a material, with where it is. */
export interface DossierRow {
  node: BundleNode;
  tier: Tier;
  claimIds: string[];
  /** ISO country code of the place the row is in, when the bundle places it. */
  country?: string | undefined;
  /** The place the row is drawn at. */
  place?: Place | undefined;
  /** Straight-line kilometres from the shop, or null when the place or the shop is not located. */
  km: number | null;
  /** A context place is a record about the company, not where this part was made (E3). */
  context: boolean;
  /** Distinct applicability scopes in the direct relationship support, or the row support. */
  scopes: ClaimScope[];
}

/** A maker upstream of the part, with the company sites it operates (E1). */
export interface DossierMaker extends DossierRow {
  sites: DossierRow[];
}

/** A material that goes into the part, with the materials that go into it in turn. */
export interface DossierMaterial extends DossierRow {
  inputs: DossierRow[];
}

/** Everything the dossier for one part shows, read from its supply chain (chainTree). */
export interface DossierModel {
  node: BundleNode;
  hero: boolean;
  /** The statements that say the first things about the part, in the editor's order. */
  leads: Claim[];
  makers: DossierMaker[];
  /** Company sites in the chain with no maker above them. Empty in most bundles. */
  sites: DossierRow[];
  materials: DossierMaterial[];
  openQuestions: Gap[];
  processes: ProcessStep[];
  /** Every claim behind the dossier: the part's, its chain's and its manufacturing steps'. */
  claimIds: string[];
}

/** One hero part in the overview: its makers, sites, materials and open questions. */
export interface OverviewRow {
  node: BundleNode;
  makers: string[];
  makerContext?: boolean;
  /** Brands named on the listing when no maker is named (see `makerCell`). Empty otherwise. */
  brands: string[];
  sites: number;
  materials: ResearchCoverage['materials'];
  openQuestions: number;
  claimIds: string[];
}

/** Every node in a chain tree below the root, depth first, each once. */
export function flattenChain(tree: ChainTree): ChainTree[] {
  const seen = new Set<string>();
  const walk = (current: ChainTree): ChainTree[] =>
    current.children.flatMap((child) => {
      if (seen.has(child.node.id)) {
        return [];
      }
      seen.add(child.node.id);
      return [child, ...walk(child)];
    });
  return walk(tree);
}

/**
 * The dossier for one part, built from its supply chain. Makers come first, each with the company
 * sites it operates (kind `site` under it). Materials come next, each with its own inputs beneath it.
 * Null when the node is not in the bundle.
 */
export function buildDossier(
  bundle: Bundle,
  nodeId: string,
  claims: ReadonlyMap<string, Claim>,
): DossierModel | null {
  const tree = chainTree(bundle, nodeId);
  if (tree === null) {
    return null;
  }
  const index = indexBundle(bundle);
  const place = primaryPlaceByNode(bundle);
  const roles = placeRoles(bundle);
  const purchase = purchasePlace(bundle);

  const rowFor = (child: ChainTree): DossierRow => {
    const claimIds = unique([...child.node.claim_ids, ...(child.viaEdge?.claim_ids ?? [])]);
    const rowClaims = claimIds.flatMap((id) => {
      const claim = index.claims.get(id);
      return claim === undefined ? [] : [claim];
    });
    const relationshipClaims = (child.viaEdge?.claim_ids ?? []).flatMap((id) => {
      const claim = index.claims.get(id);
      return claim === undefined ? [] : [claim];
    });
    const scopeOrder: ClaimScope[] = [
      'published_build',
      'owner_unit',
      'company_context',
      'other_units',
      'industry_context',
    ];
    const directScopes = scopeOrder.filter((candidate) =>
      relationshipClaims.some((claim) => claim.scope === candidate),
    );
    const scopes =
      directScopes.length > 0
        ? directScopes
        : scopeOrder.filter((candidate) => rowClaims.some((claim) => claim.scope === candidate));
    const located = place.get(child.node.id);
    return {
      node: child.node,
      // The relationship establishes how this item applies to the part. Node-level claims
      // describe the material or maker in general and must not lower that relationship's tier.
      tier: lineTier(
        relationshipClaims.length > 0 ? relationshipClaims.map((claim) => claim.id) : claimIds,
        claims,
      ),
      claimIds,
      country: bundle.places.find((candidate) => candidate.node_ids.includes(child.node.id))
        ?.country,
      place: located,
      km:
        located === undefined || !['site', 'place'].includes(roles.get(located.id) ?? '')
          ? null
          : kmFromPurchase(purchase, located),
      context: located !== undefined && roles.get(located.id) === 'context',
      scopes,
    };
  };

  const makers: DossierMaker[] = tree.children
    .filter((child) => child.kind === 'maker')
    .map((child) => ({
      ...rowFor(child),
      sites: child.children.filter((site) => site.kind === 'site').map(rowFor),
    }));
  const sites = tree.children.filter((child) => child.kind === 'site').map(rowFor);
  const materials: DossierMaterial[] = tree.children
    .filter((child) => child.kind === 'material')
    .map((child) => ({
      ...rowFor(child),
      inputs: child.children.filter((input) => input.kind === 'material').map(rowFor),
    }));

  const processes = processesForNode(bundle, nodeId);
  const claimIds = unique([
    ...(index.nodes.get(nodeId)?.claim_ids ?? []),
    ...makers.flatMap((row) => [...row.claimIds, ...row.sites.flatMap((site) => site.claimIds)]),
    ...sites.flatMap((row) => row.claimIds),
    ...materials.flatMap((row) => [
      ...row.claimIds,
      ...row.inputs.flatMap((input) => input.claimIds),
    ]),
    ...processes.flatMap((step) => step.claim_ids),
  ]);

  return {
    node: tree.node,
    hero: bundle.hero_node_ids.includes(nodeId),
    leads: leadClaims(bundle, nodeId),
    makers,
    sites,
    materials,
    openQuestions: openQuestionsFor(bundle, nodeId),
    processes,
    claimIds,
  };
}

/** The hero parts, each with the makers, sites, materials and open questions, from the same chains. */
export function overviewRows(bundle: Bundle): OverviewRow[] {
  const index = indexBundle(bundle);
  return bundle.hero_node_ids.flatMap((id) => {
    const node = index.nodes.get(id);
    const tree = chainTree(bundle, id);
    if (node === undefined || tree === null) {
      return [];
    }
    const chain = flattenChain(tree);
    const makers = tree.children.filter((child) => child.kind === 'maker');
    const sites = chain.filter((member) => member.kind === 'site');
    return [
      {
        node,
        makers: makers.map((maker) => maker.node.label),
        makerContext: makers.some((maker) =>
          (maker.viaEdge?.claim_ids ?? []).some(
            (claimId) => index.claims.get(claimId)?.scope === 'company_context',
          ),
        ),
        brands:
          makers.length > 0
            ? []
            : brandsNamedFor(bundle, id).map((item) => brandShortName(item.label)),
        sites: sites.length,
        materials: coverageFor(bundle, id).materials,
        openQuestions: openQuestionsFor(bundle, id).length,
        claimIds: unique([
          ...node.claim_ids,
          ...chain.flatMap((member) => [
            ...member.node.claim_ids,
            ...(member.viaEdge?.claim_ids ?? []),
          ]),
        ]).filter((claimId) => index.claims.has(claimId)),
      },
    ];
  });
}
