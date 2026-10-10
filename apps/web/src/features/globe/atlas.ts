import { geoGraticule, type GeoPermissibleObjects } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import countriesTopology from 'world-atlas/countries-110m.json';

/** The fixed geography the globe draws: country fills, the borders between them, and the graticule. */
export interface Atlas {
  land: GeoPermissibleObjects;
  borders: GeoPermissibleObjects;
  graticule: GeoPermissibleObjects;
}

type CountriesTopology = typeof countriesTopology;

/** Spacing of the meridians and parallels, in degrees. */
const GRATICULE_STEP_DEG = 30;

function buildAtlas(topology: CountriesTopology): Atlas {
  const countries = topology.objects.countries;
  return {
    land: feature(topology, countries),
    borders: mesh(topology, countries, (a, b) => a !== b),
    graticule: geoGraticule()
      .step([GRATICULE_STEP_DEG, GRATICULE_STEP_DEG])
      .extentMinor([
        [-180, -80],
        [180, 80],
      ])
      .extentMajor([
        [-180, -90],
        [180, 90],
      ])(),
  };
}

/** The 110m countries: the default, drawn for the whole globe. */
export const atlas: Atlas = buildAtlas(countriesTopology);

/**
 * The 50m countries, for the close views, where the 110m coastline shows its facets. Loaded on first
 * use, so only a globe that is zoomed in pays for the larger chunk.
 */
let detailPromise: Promise<Atlas> | null = null;

/**
 * The same promise for every caller once it has resolved. A failed import clears the cache, so the
 * renderer's own retries, with their backoff, start a new import.
 */
export function loadDetailAtlas(): Promise<Atlas> {
  detailPromise ??= import('world-atlas/countries-50m.json').then(
    (module) => buildAtlas(module.default),
    (error: unknown) => {
      detailPromise = null;
      throw error;
    },
  );
  return detailPromise;
}
