import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { greatCircleAngle, precisionRank } from '../../data';

import { clusterPlaces } from './clusters';
import { buildGlobeData } from './data';
import { frameView, MAX_ZOOM, MIN_ZOOM } from './framing';
import { groupLabels, layoutLabels, labelPriority, type PointLabel } from './labels';
import { screenPoint, type PlateSize } from './projection';

import type { Bundle } from '../../contract/types';

/*
 * The framing, clustering and labels against the shipped X-LAB RS7 data: the cases the stage must get
 * right. The bundle is read from the repository, as the product data tests do. The plate is the one the
 * stage gives the globe at 1440 by 900: a 503 by 480 box.
 */
const bundlePath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../../data/products/xlab-rs7/bundle.json',
);

const PLATE: PlateSize = { width: 503, height: 480 };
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
/** The two places a frame's step draws, both in the Shenzhen area of China. */
const FRAME_PLACES = ['shenzhen', 'frm-guangming'];

// The geometry needs only places, routes, edges, nodes and claims. The bundle is read as the product
// data is, without the strict parse, so these cases do not move with the contract's own changes.
const bundle: Bundle | null = existsSync(bundlePath)
  ? (JSON.parse(readFileSync(bundlePath, 'utf8')) as Bundle)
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
    return { id, lat: place.lat, lon: place.lon, label: place.label, precision: place.precision };
  });
}

describe.skipIf(bundle === null)('framing the shipped X-LAB RS7 cases', () => {
  it('fits the seven groupset sites in one view, centred near the South China Sea, all on the plate', () => {
    const sites = placesOf(GROUPSET_SITES);
    expect(clusterPlaces(sites)).toHaveLength(1);

    const view = frameView(sites);
    expect(view).not.toBeNull();
    const centre = { lat: view?.lat ?? 0, lon: view?.lon ?? 0 };
    expect(greatCircleAngle(centre, SOUTH_CHINA_SEA)).toBeLessThan(15);
    expect(view?.zoom ?? 0).toBeGreaterThanOrEqual(MIN_ZOOM);
    expect(view?.zoom ?? MAX_ZOOM + 1).toBeLessThan(MAX_ZOOM);

    const cameraView = { lat: view?.lat ?? 0, lon: view?.lon ?? 0, zoom: view?.zoom ?? MIN_ZOOM };
    for (const site of sites) {
      expect(screenPoint(cameraView, PLATE, site.lat, site.lon).visible).toBe(true);
    }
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

  it('labels all seven groupset sites on the plate, each on its own or merged with a near neighbour', () => {
    if (bundle === null) {
      return;
    }
    const sites = placesOf(GROUPSET_SITES);
    const view = frameView(sites);
    const cameraView = { lat: view?.lat ?? 0, lon: view?.lon ?? 0, zoom: view?.zoom ?? MIN_ZOOM };
    const items: PointLabel[] = sites.map((site) => {
      const screen = screenPoint(cameraView, PLATE, site.lat, site.lon);
      return {
        id: site.id,
        x: screen.x,
        y: screen.y,
        name: site.label.split(',')[0] ?? site.label,
        km: null,
        detail: null,
        active: true,
        priority: labelPriority({
          active: true,
          cited: false,
          precisionRank: precisionRank(site.precision),
        }),
      };
    });
    const groups = groupLabels(items);
    const placed = layoutLabels(
      groups.map((group) => ({
        id: group.key,
        x: group.x,
        y: group.y,
        width: 110,
        height: 28,
        priority: group.priority,
      })),
      PLATE,
      { cx: PLATE.width / 2, cy: PLATE.height / 2, r: 0.985 * 240 * (view?.zoom ?? 1) },
    );
    expect(placed.size).toBe(groups.length);
    expect(groups.flatMap((group) => group.members)).toHaveLength(7);
  });

  it('shows the frame step zoomed in, with its two Shenzhen-area sites merged into one label', () => {
    if (bundle === null) {
      return;
    }
    const places = placesOf(FRAME_PLACES);
    const view = frameView(places);
    expect(view?.zoom).toBe(MAX_ZOOM);

    const cameraView = { lat: view?.lat ?? 0, lon: view?.lon ?? 0, zoom: MAX_ZOOM };
    const [first, second] = places.map((place) =>
      screenPoint(cameraView, PLATE, place.lat, place.lon),
    );
    expect(first?.visible).toBe(true);
    expect(second?.visible).toBe(true);
    const apart = Math.hypot(
      (first?.x ?? 0) - (second?.x ?? 0),
      (first?.y ?? 0) - (second?.y ?? 0),
    );
    expect(apart).toBeLessThan(14);

    const data = buildGlobeData(bundle, {
      activeNodeIds: ['frame'],
      activePlaceIds: FRAME_PLACES,
      activeRouteIds: [],
      possibleFromPlaceIds: FRAME_PLACES,
      sitePlaceIds: FRAME_PLACES,
    });
    expect(data.focus?.zoom).toBe(MAX_ZOOM);
    expect(data.exit?.name).toBe('San Francisco');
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
    expect(
      clusterPlaces(placesOf(['frm-ehime', 'frm-decatur', 'frm-spartanburg']))
        .map((cluster) => cluster.length)
        .sort(),
    ).toEqual([1, 2]);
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
      expect(greatCircleAngle(centre, site)).toBeLessThan(90);
    }
  });
});
