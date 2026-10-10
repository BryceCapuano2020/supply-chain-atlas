import type { Bundle } from '../contract/types';
import type { GlobeViewMode } from '../features/globe';
import { supplyChainFor, type JourneyStep } from '../features/journey';

/** What the stage shows for one moment: the highlighted part, and the places and lines around it. */
export interface StageView {
  /** The part highlighted on the bike and connected to the globe. */
  focusNodeId: string | null;
  nodeIds: string[];
  placeIds: string[];
  routeIds: string[];
  /** Places that get a possible path to the purchase place. */
  possibleFromPlaceIds: string[];
  /** Places that are candidate sites (E1) for the focused part, or for every hero in an overview. */
  sitePlaceIds: string[];
  /** How the globe is framed: fit the active places, or keep the whole globe turning. */
  globeView: GlobeViewMode;
}

function unique(items: readonly string[]): string[] {
  return [...new Set(items)];
}

/** Places of the given nodes' candidate sites. Each site is a plant a maker operates. */
function sitePlacesFor(bundle: Bundle, nodeIds: readonly string[]): string[] {
  const sites = new Set<string>();
  for (const nodeId of nodeIds) {
    for (const site of supplyChainFor(bundle, nodeId).sites) {
      sites.add(site.id);
    }
  }
  return bundle.places
    .filter((place) => place.node_ids.some((id) => sites.has(id)))
    .map((place) => place.id);
}

/**
 * The stage for one journey step. Part and materials steps follow the step's own lists. Any
 * other component the reader picks gets the same treatment from its supply chain. Intro and
 * explode show nothing highlighted, and the globe turns on its own. The overview shows everything,
 * framed cluster by cluster.
 */
export function stageView(
  bundle: Bundle,
  step: JourneyStep,
  pickedNodeId: string | null,
): StageView {
  if (pickedNodeId !== null && pickedNodeId !== step.nodeId) {
    return pickedView(bundle, pickedNodeId);
  }
  if (step.kind === 'overview') {
    // Every located place, framed cluster by cluster on a tour. No part is picked, so no leader shows.
    return {
      focusNodeId: null,
      nodeIds: bundle.nodes.map((node) => node.id),
      placeIds: bundle.places.map((place) => place.id),
      routeIds: bundle.routes.map((route) => route.id),
      possibleFromPlaceIds: [],
      sitePlaceIds: sitePlacesFor(bundle, bundle.hero_node_ids),
      globeView: 'frame',
    };
  }
  if (step.kind === 'intro' || step.kind === 'explode') {
    // No place is active: every located place is a quiet dot while the globe turns on its own.
    return {
      focusNodeId: null,
      nodeIds: [],
      placeIds: [],
      routeIds: [],
      possibleFromPlaceIds: [],
      sitePlaceIds: [],
      globeView: 'default',
    };
  }
  return {
    focusNodeId: step.nodeId,
    nodeIds: step.nodeIds,
    placeIds: step.placeIds,
    routeIds: step.routeIds,
    possibleFromPlaceIds: step.placeIds,
    sitePlaceIds: step.nodeId === null ? [] : sitePlacesFor(bundle, [step.nodeId]),
    globeView: 'frame',
  };
}

/** A component the reader picked: its own chain, places and routes, framed on the globe. */
function pickedView(bundle: Bundle, nodeId: string): StageView {
  const chain = supplyChainFor(bundle, nodeId);
  const nodeIds = unique([
    nodeId,
    ...chain.makers.map((node) => node.id),
    ...chain.sites.map((node) => node.id),
    ...chain.materials.map((node) => node.id),
  ]);
  const scope = new Set(nodeIds);
  const placeIds = bundle.places
    .filter((place) => place.node_ids.some((id) => scope.has(id)))
    .map((place) => place.id);
  const routeIds = bundle.routes
    .filter((route) => route.node_ids.some((id) => scope.has(id)))
    .map((route) => route.id);
  return {
    focusNodeId: nodeId,
    nodeIds,
    placeIds,
    routeIds,
    possibleFromPlaceIds: placeIds,
    sitePlaceIds: sitePlacesFor(bundle, [nodeId]),
    globeView: 'frame',
  };
}

/**
 * What the chapter below the stage describes. A part or materials step shows that part. The intro,
 * the exploded view and the overview show the overview chapter, the hero parts side by side.
 */
export function chapterNodeId(steps: readonly JourneyStep[], index: number): string | null {
  const step = steps[Math.min(index, steps.length - 1)];
  return step?.nodeId ?? null;
}

/** True when the chapter for this step is the overview of all hero parts. */
export function isOverviewChapter(steps: readonly JourneyStep[], index: number): boolean {
  return chapterNodeId(steps, index) === null;
}
