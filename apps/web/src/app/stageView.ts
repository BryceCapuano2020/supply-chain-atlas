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
  /** How the globe is framed: fit the active places, centre on them wide, or keep the default view. */
  globeView: GlobeViewMode;
}

function unique(items: readonly string[]): string[] {
  return [...new Set(items)];
}

/**
 * The stage for one journey step. Part and materials steps follow the step's own lists. Any
 * other component the reader picks gets the same treatment from its supply chain. Intro and
 * explode show nothing highlighted, and the overview shows everything.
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
    return {
      focusNodeId: null,
      nodeIds: bundle.nodes.map((node) => node.id),
      placeIds: bundle.places.map((place) => place.id),
      routeIds: bundle.routes.map((route) => route.id),
      possibleFromPlaceIds: [],
      globeView: 'hemisphere',
    };
  }
  if (step.kind === 'intro' || step.kind === 'explode') {
    return {
      focusNodeId: null,
      nodeIds: [],
      placeIds: [],
      routeIds: [],
      possibleFromPlaceIds: [],
      globeView: 'default',
    };
  }
  return {
    focusNodeId: step.nodeId,
    nodeIds: step.nodeIds,
    placeIds: step.placeIds,
    routeIds: step.routeIds,
    possibleFromPlaceIds: step.placeIds,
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
    globeView: 'frame',
  };
}

/**
 * The step whose part the chapter describes. A step with a hero shows that hero. Steps without
 * one (intro, explode, overview) keep the part of the most recent step that had one.
 */
export function chapterNodeId(steps: readonly JourneyStep[], index: number): string | null {
  for (let position = Math.min(index, steps.length - 1); position >= 0; position -= 1) {
    const nodeId = steps[position]?.nodeId;
    if (nodeId) {
      return nodeId;
    }
  }
  return steps.find((step) => step.nodeId !== null)?.nodeId ?? null;
}
