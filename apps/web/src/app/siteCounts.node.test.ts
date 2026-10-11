import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { buildGlobeData } from '../features/globe';
import { clusterCaption, countryOf } from '../features/globe/labels';
import { buildJourney, glanceFor, bundleCounts, candidateSiteCount } from '../features/journey';
import { testBikeBundle } from '../test/fixtures/bundle';

import { globeFigureName } from './stageCopy';
import { stageView } from './stageView';

import type { Bundle } from '../contract/types';

/** The item the study ships: read as the build reads it, so the test states what a reader sees. */
const realBundle = JSON.parse(
  readFileSync(
    resolve(
      dirname(fileURLToPath(import.meta.url)),
      '../../../../data/products/xlab-rs7/bundle.json',
    ),
    'utf8',
  ),
) as Bundle;

/** Every "N sites on record" (or "N candidate sites on record") on screen, as numbers, in the order they appear. */
function siteCountsIn(text: string): number[] {
  const words: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
  };
  const found: number[] = [];
  for (const match of text.matchAll(
    /(\d+|[A-Za-z]+) (?:candidate )?sites? (?:(?:are|is) )?on record/g,
  )) {
    const token = (match[1] ?? '').toLowerCase();
    const value = /^\d+$/.test(token) ? Number(token) : words[token];
    if (value !== undefined) {
      found.push(value);
    }
  }
  return found;
}

/**
 * Every place a candidate-site count is printed on the overview: the intro's and the overview's captions, the
 * globe's figure name, its cluster labels, and the evidence line. Each must print the same number of sites.
 */
function overviewSiteCounts(bundle: Bundle): number[] {
  const steps = buildJourney(bundle);
  const overview = steps.find((step) => step.kind === 'overview');
  if (overview === undefined) {
    throw new Error('no overview step');
  }
  const counts = bundleCounts(bundle);
  const view = stageView(bundle, overview, null);
  const globe = buildGlobeData(bundle, {
    activeNodeIds: view.nodeIds,
    activePlaceIds: view.placeIds,
    activeRouteIds: view.routeIds,
    sitePlaceIds: view.sitePlaceIds,
    view: view.globeView,
  });
  const sites = globe.points.filter((point) => point.site === true);
  const countries = sites.map((point) => countryOf(point.label));
  const figure = globeFigureName({
    part: null,
    sites: counts.candidateSites,
    countries: counts.siteCountries,
    located: globe.points.length,
  });
  const cluster = clusterCaption(countries);
  const evidence = `${glanceFor(bundle, overview).sites}`;
  const overviewLine = overview.lines[0]?.text ?? '';
  const intro = steps[0]?.lines[0]?.text ?? '';
  return [
    ...siteCountsIn(overviewLine),
    ...siteCountsIn(figure),
    ...siteCountsIn(cluster),
    ...siteCountsIn(`${evidence} candidate sites on record`),
    ...siteCountsIn(intro),
  ];
}

describe('the number of candidate sites, everywhere it is printed', () => {
  it('states one number on the overview of the real study, in the caption, the globe and the evidence line', () => {
    const counts = bundleCounts(realBundle);
    expect(counts.candidateSites).toBe(candidateSiteCount(realBundle, realBundle.hero_node_ids));
    expect(counts.candidateSites).toBeGreaterThan(0);
    const found = overviewSiteCounts(realBundle);
    expect(found.length).toBeGreaterThanOrEqual(3);
    expect(new Set(found)).toEqual(new Set([counts.candidateSites]));
  });

  it('states one number on the overview of the test bike too', () => {
    const found = overviewSiteCounts(testBikeBundle);
    expect(new Set(found)).toEqual(
      new Set([candidateSiteCount(testBikeBundle, testBikeBundle.hero_node_ids)]),
    );
  });
});
