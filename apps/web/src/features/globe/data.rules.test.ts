import { describe, expect, it } from 'vitest';

import { greatCircleAngle } from '../../data';
import { testBikeBundle } from '../../test/fixtures/bundle';

import { buildGlobeData } from './data';

import type { Bundle, Edge, Place } from '../../contract/types';

/** The fixture plus one candidate site: a facility a company operates, with a place of its own. */
function withSite(): Bundle {
  const site: Place = {
    id: 'pl-site',
    label: 'Guangming, China · Xidesheng plant',
    lat: 22.755,
    lon: 113.931,
    country: 'CN',
    precision: 'city',
    role: 'facility_city',
    claim_ids: ['c-frame-plant'],
    node_ids: ['site_plant'],
  };
  const operates: Edge = {
    id: 'e-site-operates',
    source: 'site_plant',
    target: 'test_cycle',
    relationship: 'operates_site',
    claim_ids: ['c-company'],
  };
  const nodes = [
    ...testBikeBundle.nodes,
    {
      id: 'site_plant',
      label: 'Site plant',
      kind: 'facility' as const,
      category: 'plant',
      chain_tier: 2 as const,
      claim_ids: ['c-frame-plant'],
    },
  ];
  return {
    ...structuredClone(testBikeBundle),
    nodes,
    places: [...testBikeBundle.places, site],
    edges: [...testBikeBundle.edges, operates],
  };
}

describe('buildGlobeData honesty rules', () => {
  it('never draws a candidate-site relationship as an arc (E1)', () => {
    const data = buildGlobeData(withSite(), {
      activeNodeIds: ['site_plant', 'test_cycle'],
      activePlaceIds: [],
      activeRouteIds: [],
    });
    expect(data.arcs.some((arc) => arc.id === 'e-site-operates')).toBe(false);
  });

  it('marks a candidate site as a site, so it is a hollow ring and never a solid line', () => {
    const data = buildGlobeData(withSite(), {
      activeNodeIds: [],
      activePlaceIds: [],
      activeRouteIds: [],
      sitePlaceIds: ['pl-site'],
    });
    const point = data.points.find((candidate) => candidate.id === 'pl-site');
    expect(point?.site).toBe(true);
    expect(point?.role).toBe('site');
  });

  it('tags a country total as industry data in its caption, and draws it only when active', () => {
    const bundle = {
      ...testBikeBundle,
      places: [
        ...testBikeBundle.places,
        {
          id: 'country-total',
          label: 'Taiwan',
          lat: 23.7,
          lon: 121,
          country: 'TW',
          precision: 'country',
          role: 'industry',
          claim_ids: [],
          node_ids: ['material_aluminium'],
        },
      ],
    };
    const quiet = buildGlobeData(bundle, {
      activeNodeIds: [],
      activePlaceIds: [],
      activeRouteIds: [],
    });
    expect(quiet.points.some((point) => point.id === 'country-total')).toBe(false);

    const active = buildGlobeData(bundle, {
      activeNodeIds: ['material_aluminium'],
      activePlaceIds: [],
      activeRouteIds: [],
    });
    expect(active.points.find((point) => point.id === 'country-total')).toMatchObject({
      role: 'industry',
      caption: 'Taiwan · industry data',
    });
  });

  it('gives an active place its straight-line distance from the shop in its caption', () => {
    const data = buildGlobeData(testBikeBundle, {
      activeNodeIds: [],
      activePlaceIds: ['pl-plant'],
      activeRouteIds: [],
    });
    const plant = data.points.find((point) => point.id === 'pl-plant');
    expect(plant?.km).not.toBeNull();
    expect(plant?.caption).toMatch(/· [\d,]+ km$/);
  });

  it('draws a possible path only when both ends sit inside the visible cap of the focus', () => {
    // The shop at the origin, a plant 25 degrees away, and a mill 40 degrees the other way.
    const bundle = structuredClone(testBikeBundle);
    const places = bundle.places.map((place) => {
      if (place.id === 'pl-assembly') return { ...place, lat: 0, lon: 0 };
      if (place.id === 'pl-plant') return { ...place, lat: 5, lon: 25 };
      if (place.id === 'pl-mill') return { ...place, lat: -8, lon: -40 };
      return place;
    });
    const data = buildGlobeData(
      { ...bundle, places },
      {
        activeNodeIds: ['frame'],
        activePlaceIds: ['pl-plant', 'pl-mill'],
        activeRouteIds: [],
        possibleFromPlaceIds: ['pl-plant', 'pl-mill'],
      },
    );
    const focus = data.focus;
    expect(focus).not.toBeNull();
    const possible = data.arcs.filter((arc) => arc.kind === 'possible');
    // The plant already has a recorded route to the shop, so no possible path repeats that line.
    expect(possible.map((arc) => arc.id)).not.toContain('possible:pl-plant');
    expect(possible.map((arc) => arc.id)).toContain('possible:pl-mill');

    const centre = { lat: focus?.lat ?? 0, lon: focus?.lon ?? 0 };
    // An orthographic view shows exactly the near hemisphere, whatever its zoom.
    const cap = 90;
    for (const arc of possible) {
      expect(greatCircleAngle(centre, arc.from)).toBeLessThan(cap);
      expect(greatCircleAngle(centre, arc.to)).toBeLessThan(cap);
    }
  });

  it('never draws a context place or a context edge as supply', () => {
    const data = buildGlobeData(testBikeBundle, {
      activeNodeIds: ['test_cycle', 'bike'],
      activePlaceIds: [],
      activeRouteIds: [],
    });
    for (const arc of data.arcs) {
      expect(arc.kind).not.toBe('context');
    }
  });
});
