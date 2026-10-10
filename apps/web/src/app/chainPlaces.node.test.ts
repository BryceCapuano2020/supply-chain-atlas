import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { parseBundle } from '../contract/schema';
import { supplyChainFor } from '../data';
import { buildGlobeData } from '../features/globe/data';
import { buildJourney } from '../features/journey/buildJourney';

import { stageView } from './stageView';

import type { Bundle, BundleNode, Place } from '../contract/types';
import type { JourneyStep } from '../features/journey';

/*
 * A place is highlighted on a step only when it belongs to that step's own chain (or is the purchase
 * place), and a candidate-site ring only when it is one of the focused part's sites. Checked on the
 * shipped X-LAB RS7 bundle, with the expected places worked out from the supply chain, not from the
 * journey's own lists.
 */
const bundlePath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../data/products/xlab-rs7/bundle.json',
);
const bundle: Bundle = parseBundle(JSON.parse(readFileSync(bundlePath, 'utf8')) as unknown);
const steps = buildJourney(bundle);

/** The ids of the places attached to any of the given nodes, sorted. */
function placesOf(nodes: readonly BundleNode[]): string[] {
  const ids = new Set(nodes.map((node) => node.id));
  return bundle.places
    .filter((place: Place) => place.node_ids.some((id) => ids.has(id)))
    .map((place) => place.id)
    .sort();
}

/** What the stage highlights on a step: the active places, and the candidate-site rings. */
function drawnFor(step: JourneyStep) {
  const view = stageView(bundle, step, null);
  const globe = buildGlobeData(bundle, {
    activeNodeIds: view.nodeIds,
    activePlaceIds: view.placeIds,
    activeRouteIds: view.routeIds,
    possibleFromPlaceIds: view.possibleFromPlaceIds,
    sitePlaceIds: view.sitePlaceIds,
    view: view.globeView,
  });
  return {
    active: globe.points
      .filter((point) => point.active && !point.purchase)
      .map((point) => point.id)
      .sort(),
    rings: globe.points
      .filter((point) => point.site === true && !point.purchase)
      .map((point) => point.id)
      .sort(),
  };
}

const partSteps = steps.filter((step) => step.kind === 'part');
const materialsSteps = steps.filter((step) => step.kind === 'materials');

describe('the places a step highlights, on the shipped RS7 bundle', () => {
  it('finds a part step for every hero part', () => {
    expect(partSteps.map((step) => step.nodeId)).toEqual(bundle.hero_node_ids);
  });

  it.each(bundle.hero_node_ids)(
    'highlights exactly the chain places of the part %s, and rings only its sites',
    (heroId) => {
      const step = partSteps.find((item) => item.nodeId === heroId);
      expect(step).toBeDefined();
      if (step === undefined) {
        return;
      }
      const hero = bundle.nodes.filter((node) => node.id === heroId);
      const chain = supplyChainFor(bundle, heroId);
      const drawn = drawnFor(step);

      expect(drawn.active).toEqual(placesOf([...hero, ...chain.makers, ...chain.sites]));
      // A ring is a candidate site, or the place of a company in the chain (E1).
      const companies = chain.makers.filter((node) => node.kind === 'actor');
      expect(drawn.rings).toEqual(placesOf([...chain.sites, ...companies]));
    },
  );

  const materialHeroes = bundle.hero_node_ids.filter(
    (id) => supplyChainFor(bundle, id).materials.length > 0,
  );

  it('has a materials step exactly for the parts with tier-3 materials', () => {
    expect(materialsSteps.map((step) => step.nodeId)).toEqual(materialHeroes);
  });

  it.each(materialHeroes)('highlights exactly the places of the materials of %s', (heroId) => {
    const step = materialsSteps.find((item) => item.nodeId === heroId);
    expect(step).toBeDefined();
    if (step === undefined) {
      return;
    }
    const chain = supplyChainFor(bundle, heroId);
    const drawn = drawnFor(step);
    expect(drawn.active).toEqual(placesOf(chain.materials));
    expect(drawn.rings).toEqual(placesOf(chain.sites));
  });

  it('does not ring the rear derailleur step with a site of another part', () => {
    const step = partSteps.find((item) => item.nodeId === 'rear_derailleur');
    expect(step).toBeDefined();
    if (step === undefined) {
      return;
    }
    const drawn = drawnFor(step);
    expect(drawn.rings).toHaveLength(7);
    for (const id of ['shenzhen', 'dongguan', 'frm-guangming', 'frm-ehime']) {
      expect(drawn.rings).not.toContain(id);
      expect(drawn.active).not.toContain(id);
    }
  });

  it('draws no ring on the introduction or the exploded view', () => {
    const quiet = steps.filter((item) => item.kind === 'intro' || item.kind === 'explode');
    expect(quiet).toHaveLength(2);
    expect(quiet.map((step) => drawnFor(step).rings)).toEqual([[], []]);
  });
});
