import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { parseBundle } from '../../contract/schema';
import { greatCircleAngle } from '../../data';

import { clusterPlaces } from './clusters';
import { buildGlobeData } from './data';
import { FILL_LIMIT, frameView, MAX_ALTITUDE, MIN_ALTITUDE } from './framing';
import { visibleCapDeg } from './geo';

import type { Bundle } from '../../contract/types';

/*
 * The framing and clustering against the shipped X-LAB RS7 data, the cases the stage must get right.
 * The bundle is read from the repository, as the product data tests do.
 */
const bundlePath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../../data/products/xlab-rs7/bundle.json',
);

const SOUTH_CHINA_SEA = { lat: 12, lon: 114 };
/** The seven candidate sites of the Shimano groupset: Japan, China, Singapore, Malaysia, Philippines. */
const GROUPSET_SITES = [
  'grp-place-sakai',
  'grp-place-shimonoseki',
  'grp-place-singapore',
  'grp-place-pekan-nenas',
  'grp-place-kunshan',
  'grp-place-tianjin',
  'grp-place-batangas',
];
const SAN_FRANCISCO = 'san-francisco';

const bundle: Bundle | null = existsSync(bundlePath)
  ? parseBundle(JSON.parse(readFileSync(bundlePath, 'utf8')) as unknown)
  : null;

function placesOf(ids: readonly string[]) {
  if (bundle === null) {
    throw new Error('the shipped bundle is missing');
  }
  return ids.map((id) => {
    const place = bundle.places.find((item) => item.id === id);
    if (place === undefined) {
      throw new Error(`no place ${id}`);
    }
    return { id, lat: place.lat, lon: place.lon };
  });
}

describe.skipIf(bundle === null)('framing the shipped X-LAB RS7 cases', () => {
  it('fits the seven groupset sites in one view, centred near the South China Sea, all visible', () => {
    const sites = placesOf(GROUPSET_SITES);
    expect(clusterPlaces(sites)).toHaveLength(1);

    const view = frameView(sites);
    expect(view).not.toBeNull();
    const centre = { lat: view?.lat ?? 0, lon: view?.lon ?? 0 };
    expect(greatCircleAngle(centre, SOUTH_CHINA_SEA)).toBeLessThan(15);

    const visible = visibleCapDeg(view?.altitude ?? MIN_ALTITUDE);
    for (const site of sites) {
      expect(greatCircleAngle(centre, site)).toBeLessThan(visible);
    }
    expect(view?.fill ?? 1).toBeLessThanOrEqual(FILL_LIMIT);
    expect(view?.altitude ?? 0).toBeGreaterThanOrEqual(MIN_ALTITUDE);
    expect(view?.altitude ?? 0).toBeLessThanOrEqual(MAX_ALTITUDE);
  });

  it('gives the groupset part one view, and points its possible paths at the shop off the limb', () => {
    if (bundle === null) {
      return;
    }
    const data = buildGlobeData(bundle, {
      activeNodeIds: ['rear_derailleur'],
      activePlaceIds: GROUPSET_SITES,
      activeRouteIds: [],
      possibleFromPlaceIds: GROUPSET_SITES,
      sitePlaceIds: GROUPSET_SITES,
    });
    expect(data.tour).toHaveLength(1);
    expect(data.exit).not.toBeNull();
    expect(data.exit?.name).toBe('San Francisco');
    // The nearest of the seven is the shortest path: Sakai, about 8,650 km as the crow flies.
    expect(data.exit?.paths[0]?.km).toBe(8650);
    expect(data.exit?.paths).toHaveLength(7);
    expect(data.arcs.filter((arc) => arc.kind === 'possible')).toHaveLength(7);
    expect(data.points.find((point) => point.id === SAN_FRANCISCO)?.purchase).toBe(true);
  });

  it('gives Ehime, Decatur and Moore two clusters: Japan on its own, the south-eastern United States together', () => {
    if (bundle === null) {
      return;
    }
    const data = buildGlobeData(bundle, {
      activeNodeIds: [],
      activePlaceIds: ['frm-ehime', 'frm-decatur', 'frm-spartanburg'],
      activeRouteIds: [],
    });
    expect(data.tour).toHaveLength(2);
    expect(clusterPlaces(placesOf(['frm-ehime', 'frm-decatur', 'frm-spartanburg']))).toHaveLength(
      2,
    );
  });

  it('gives Thailand, Indonesia and Cote d Ivoire two clusters: Thailand with Indonesia, Cote d Ivoire alone', () => {
    if (bundle === null) {
      return;
    }
    const data = buildGlobeData(bundle, {
      activeNodeIds: [],
      activePlaceIds: ['tyr-thailand', 'tyr-indonesia', 'tyr-cote-divoire'],
      activeRouteIds: [],
    });
    expect(data.tour).toHaveLength(2);
    const clusters = clusterPlaces(
      placesOf(['tyr-thailand', 'tyr-indonesia', 'tyr-cote-divoire']),
    ).map((cluster) => cluster.map((place) => place.id).sort());
    expect(clusters).toEqual([['tyr-indonesia', 'tyr-thailand'], ['tyr-cote-divoire']]);
  });

  it('keeps the purchase place out of the groupset view, as it is far from the makers', () => {
    if (bundle === null) {
      return;
    }
    const data = buildGlobeData(bundle, {
      activeNodeIds: ['rear_derailleur'],
      activePlaceIds: GROUPSET_SITES,
      activeRouteIds: [],
    });
    const sites = placesOf(GROUPSET_SITES);
    const centre = { lat: data.focus?.lat ?? 0, lon: data.focus?.lon ?? 0 };
    const sanFrancisco = placesOf([SAN_FRANCISCO])[0];
    expect(greatCircleAngle(centre, sanFrancisco ?? centre)).toBeGreaterThan(60);
    for (const site of sites) {
      expect(greatCircleAngle(centre, site)).toBeLessThan(visibleCapDeg(MIN_ALTITUDE));
    }
  });
});
