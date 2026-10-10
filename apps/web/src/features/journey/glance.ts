import { countTierIds, farthestSite, placeName, purchasePlace, supplyChainFor } from '../../data';

import { candidateSiteNodes } from './counts';

import type { JourneyStep } from './buildJourney';
import type { Bundle, BundleNode, Claim, Place } from '../../contract/types';

/** Counts for the "at a glance" block of one step. Every number comes from the bundle. */
export interface StepGlance {
  makers: number;
  sites: number;
  materials: number;
  openQuestions: number;
  /** Statements the step's own claims carry, by tier. */
  cited: number;
  probable: number;
  /** The candidate site furthest from the shop, as the crow flies (not a route). Null with none located. */
  farthest: { name: string; km: number } | null;
}

function isMaker(node: BundleNode): boolean {
  return node.kind === 'actor' || (node.chain_tier === 2 && node.kind !== 'facility');
}

function isMaterial(node: BundleNode): boolean {
  return node.chain_tier === 3 && node.kind !== 'facility';
}

/** The located places of a set of nodes. */
function placesOf(bundle: Bundle, nodeIds: ReadonlySet<string>): Place[] {
  return bundle.places.filter((place) => place.node_ids.some((id) => nodeIds.has(id)));
}

function farthestGlance(
  purchase: Place | undefined,
  places: readonly Place[],
): StepGlance['farthest'] {
  const found = farthestSite(purchase, places);
  return found === null ? null : { name: placeName(found.place.label), km: found.km };
}

/**
 * The at-a-glance numbers for a step. A part or materials step counts its own supply chain (the
 * hero's makers, candidate sites, materials and open questions). Intro, explode and overview
 * count the whole bundle. The evidence mix is the step's own claims.
 */
export function glanceFor(bundle: Bundle, step: JourneyStep): StepGlance {
  const claims = new Map<string, Claim>(bundle.claims.map((claim) => [claim.id, claim]));
  const mix = countTierIds(step.claimIds, claims);
  const purchase = purchasePlace(bundle);
  if ((step.kind === 'part' || step.kind === 'materials') && step.nodeId !== null) {
    const chain = supplyChainFor(bundle, step.nodeId);
    const siteIds = new Set(chain.sites.map((node) => node.id));
    const scope = new Set([
      step.nodeId,
      ...chain.makers.map((node) => node.id),
      ...chain.sites.map((node) => node.id),
      ...chain.materials.map((node) => node.id),
    ]);
    return {
      makers: chain.makers.length,
      sites: chain.sites.length,
      materials: chain.materials.length,
      openQuestions: bundle.gaps.filter((gap) => gap.node_ids.some((id) => scope.has(id))).length,
      farthest: farthestGlance(purchase, placesOf(bundle, siteIds)),
      ...mix,
    };
  }
  // The whole study counts the candidate sites of its traced parts, the same union the overview states (E1).
  const sites = candidateSiteNodes(bundle, bundle.hero_node_ids);
  const siteIds = new Set(sites.map((node) => node.id));
  return {
    makers: bundle.nodes.filter(isMaker).length,
    sites: sites.length,
    materials: bundle.nodes.filter(isMaterial).length,
    openQuestions: bundle.gaps.length,
    farthest: farthestGlance(purchase, placesOf(bundle, siteIds)),
    ...mix,
  };
}
