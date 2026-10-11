import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { greatCircleAngle, makerSites, placeName, precisionRank, purchasePlace } from '../../data';

import { clusterPlaces, CLUSTER_THRESHOLD_DEG } from './clusters';
import { buildGlobeData } from './data';
import { frameView, MAX_ZOOM, MIN_ZOOM } from './framing';
import { groupLabels, layoutLabels, labelPriority, type PointLabel } from './labels';
import { screenPoint, type PlateSize } from './projection';

import type { Bundle, Place } from '../../contract/types';

/*
 * The framing, clustering and labels against the shipped item's data: the cases the stage must get right. The
 * bundle is read from the repository, as the product data tests do, and every case is worked out from it (the
 * part with the most candidate sites, its places, the purchase place), so the checks hold for any item. The plate
 * is the one the stage gives the globe at 1440 by 900: a 503 by 480 box.
 */
const bundlePath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../../data/products/xlab-rs7/bundle.json',
);

const PLATE: PlateSize = { width: 503, height: 480 };

const bundle = JSON.parse(readFileSync(bundlePath, 'utf8')) as Bundle;

/** The located places of the candidate sites of a part, from the makers' sites, once each. */
function sitePlacesOf(partId: string): Place[] {
  const siteNodes = new Set(
    makerSites(bundle, partId).flatMap((entry) => entry.sites.map((node) => node.id)),
  );
  return bundle.places.filter((place) => place.node_ids.some((id) => siteNodes.has(id)));
}

/** The traced part with the most candidate-site places (ties to the bundle's order). */
function mostSitedPart(): { id: string; places: Place[] } | null {
  const ranked = bundle.hero_node_ids
    .map((id) => ({ id, places: sitePlacesOf(id) }))
    .filter((entry) => entry.places.length > 0)
    .sort((a, b) => b.places.length - a.places.length);
  return ranked[0] ?? null;
}

const sited = mostSitedPart();

describe.skipIf(sited === null)('framing the shipped item cases', () => {
  it("fits a part's candidate sites in one view, with every site on the plate", () => {
    const sites = sited?.places ?? [];
    const view = frameView(sites);
    expect(view).not.toBeNull();
    expect(view?.zoom ?? 0).toBeGreaterThanOrEqual(MIN_ZOOM);
    expect(view?.zoom ?? MAX_ZOOM + 1).toBeLessThanOrEqual(MAX_ZOOM);

    const cameraView = { lat: view?.lat ?? 0, lon: view?.lon ?? 0, zoom: view?.zoom ?? MIN_ZOOM };
    for (const site of sites) {
      expect(screenPoint(cameraView, PLATE, site.lat, site.lon).visible).toBe(true);
    }
  });

  it('gives a part one view, and points its possible paths at the purchase place', () => {
    const sites = sited?.places ?? [];
    const purchase = purchasePlace(bundle);
    mustExist(purchase, 'the item names no purchase place');
    const data = buildGlobeData(bundle, {
      activeNodeIds: [sited?.id ?? ''],
      activePlaceIds: sites.map((place) => place.id),
      activeRouteIds: [],
      possibleFromPlaceIds: sites.map((place) => place.id),
      sitePlaceIds: sites.map((place) => place.id),
    });
    expect(data.tour).toHaveLength(1);
    expect(data.exit).not.toBeNull();
    expect(data.exit?.name).toBe(placeName(purchase?.label ?? ''));
    expect(data.exit?.paths).toHaveLength(sites.length);
    expect(data.arcs.filter((arc) => arc.kind === 'possible')).toHaveLength(sites.length);
    expect(data.points.find((point) => point.purchase === true)?.id).toBe(purchase?.id);
    // The nearest site is the shortest path, and the paths are shortest first.
    const kms = data.exit?.paths.map((path) => path.km) ?? [];
    expect(kms).toEqual([...kms].sort((a, b) => a - b));
  });

  it('labels every candidate site of a part on the plate, each on its own or merged with a near neighbour', () => {
    const sites = sited?.places ?? [];
    const view = frameView(sites);
    const cameraView = { lat: view?.lat ?? 0, lon: view?.lon ?? 0, zoom: view?.zoom ?? MIN_ZOOM };
    const items: PointLabel[] = sites.map((site) => {
      const screen = screenPoint(cameraView, PLATE, site.lat, site.lon);
      return {
        id: site.id,
        x: screen.x,
        y: screen.y,
        name: placeName(site.label),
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
    expect(groups.flatMap((group) => group.members)).toHaveLength(sites.length);
  });

  it('clusters the located places so that no two places in different clusters are within the threshold', () => {
    const places = bundle.places.filter((place) => place.role !== 'purchase');
    const clusters = clusterPlaces(places);
    expect(clusters.flat()).toHaveLength(places.length);
    clusters.forEach((cluster, index) => {
      for (const other of clusters.slice(index + 1)) {
        for (const a of cluster) {
          for (const b of other) {
            expect(greatCircleAngle(a, b)).toBeGreaterThan(CLUSTER_THRESHOLD_DEG - 1e-6);
          }
        }
      }
    });
  });

  it('keeps every candidate site of the part on the visible side of its own view', () => {
    const sites = sited?.places ?? [];
    const view = frameView(sites);
    const centre = { lat: view?.lat ?? 0, lon: view?.lon ?? 0 };
    for (const site of sites) {
      expect(greatCircleAngle(centre, site)).toBeLessThan(90);
    }
  });
});

/** Fails the test with a reason when the item has no such case; the cases above are only worked out for an item that has one. */
function mustExist(value: unknown, reason: string): void {
  if (value === undefined || value === null) {
    throw new Error(reason);
  }
}
