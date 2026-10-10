import type { Bundle, BundleNode, Claim, Place, Tier } from '../../contract/types';
import { supplyChainFor } from './supply';
import { farthestSite, placeName } from './places';
import type { JourneyStep } from './buildJourney';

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

/** Evidence mix of a list of claims: a claim is cited only when its tier says so. */
export function evidenceMix(
  claimIds: readonly string[],
  claims: ReadonlyMap<string, Claim>,
): { cited: number; probable: number } {
  let cited = 0;
  let probable = 0;
  for (const id of new Set(claimIds)) {
    const tier: Tier | undefined = claims.get(id)?.tier;
    if (tier === 'cited') {
      cited += 1;
    } else if (tier === 'probable') {
      probable += 1;
    }
  }
  return { cited, probable };
}

/** The located places of a set of nodes. */
function placesOf(bundle: Bundle, nodeIds: ReadonlySet<string>): Place[] {
  return bundle.places.filter((place) => place.node_ids.some((id) => nodeIds.has(id)));
}

/**
 * The at-a-glance numbers for a step. A part or materials step counts its own supply chain (the
 * hero's makers, candidate sites, materials and open questions). Intro, explode and overview
 * count the whole bundle. The evidence mix is the step's own claims.
 */
export function glanceFor(bundle: Bundle, step: JourneyStep): StepGlance {
  const claims = new Map(bundle.claims.map((claim) => [claim.id, claim]));
  const mix = evidenceMix(step.claimIds, claims);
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
      farthest: farthestGlance(bundle, placesOf(bundle, siteIds)),
      ...mix,
    };
  }
  const sites = new Set(
    bundle.nodes.filter((node) => node.kind === 'facility').map((node) => node.id),
  );
  return {
    makers: bundle.nodes.filter(isMaker).length,
    sites: sites.size,
    materials: bundle.nodes.filter(isMaterial).length,
    openQuestions: bundle.gaps.length,
    farthest: farthestGlance(bundle, placesOf(bundle, sites)),
    ...mix,
  };
}

function farthestGlance(bundle: Bundle, places: readonly Place[]): StepGlance['farthest'] {
  const found = farthestSite(bundle, places);
  return found === null ? null : { name: placeName(found.place.label), km: found.km };
}
