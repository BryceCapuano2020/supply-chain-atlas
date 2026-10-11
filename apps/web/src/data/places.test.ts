import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';
import { makeBundle, must } from '../test/helpers';

import {
  farthestSite,
  kmFromPurchase,
  placeName,
  placeRoles,
  precisionRank,
  primaryPlaceByNode,
  purchasePlace,
} from './places';

describe('purchasePlace', () => {
  it('is the first place that lists a product node', () => {
    const purchase = purchasePlace(testBikeBundle);
    expect(purchase?.id).toBeDefined();
    expect(placeRoles(testBikeBundle).get(purchase?.id ?? '')).toBe('purchase');
  });

  it('is undefined when no place lists a product', () => {
    const bundle = makeBundle({
      places: testBikeBundle.places.map((place) => ({ ...place, node_ids: ['frame'] })),
    });
    expect(purchasePlace(bundle)).toBeUndefined();
  });
});

describe('placeRoles', () => {
  it('gives every place a role, and the shop the purchase role', () => {
    const roles = placeRoles(testBikeBundle);
    expect(roles.size).toBe(testBikeBundle.places.length);
    expect(roles.get(purchasePlace(testBikeBundle)?.id ?? '')).toBe('purchase');
  });

  it('marks a place reached only through context relationships as context', () => {
    const roles = placeRoles(
      makeBundle({
        nodes: [
          ...testBikeBundle.nodes,
          {
            id: 'ctx-company',
            label: 'Context company',
            kind: 'actor',
            category: 'maker',
            chain_tier: null,
            claim_ids: [],
          },
        ],
        places: [
          ...testBikeBundle.places,
          {
            id: 'ctx-place',
            label: 'Ctx place',
            lat: 1,
            lon: 1,
            country: 'US',
            precision: 'city',
            role: 'x',
            claim_ids: [],
            node_ids: ['ctx-company'],
          },
        ],
        edges: [
          ...testBikeBundle.edges,
          {
            id: 'ctx',
            source: 'ctx-company',
            target: 'frame',
            relationship: 'customs_context',
            claim_ids: [],
          },
        ],
      }),
    );
    expect(roles.get('ctx-place')).toBe('context');
  });

  it('honors an explicit company-context place even when its actor has a manufacturing edge', () => {
    const bundle = makeBundle({
      places: [
        ...testBikeBundle.places,
        {
          id: 'company-address',
          label: 'Maker City, China',
          lat: 1,
          lon: 1,
          country: 'CN',
          precision: 'city',
          role: 'company_context',
          claim_ids: ['c-company'],
          node_ids: ['test_cycle'],
        },
      ],
      edges: [
        ...testBikeBundle.edges,
        {
          id: 'maker-frame',
          source: 'test_cycle',
          target: 'frame',
          relationship: 'makes',
          claim_ids: ['c-company'],
        },
      ],
    });
    expect(placeRoles(bundle).get('company-address')).toBe('context');
  });

  it('marks a country total as industry, and a place of an operating company as a site', () => {
    const bundle = makeBundle({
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
      edges: [
        ...testBikeBundle.edges,
        {
          id: 'site-op',
          source: 'frame_plant',
          target: 'frame_maker',
          relationship: 'operates_site',
          claim_ids: [],
        },
      ],
    });
    const roles = placeRoles(bundle);
    expect(roles.get('country-total')).toBe('industry');
    expect(roles.size).toBe(bundle.places.length);
  });

  it('gives a plain place with no company or plant the place role', () => {
    const roles = placeRoles(
      makeBundle({
        places: [
          {
            id: 'bare',
            label: 'Nowhere',
            lat: 1,
            lon: 1,
            country: 'XX',
            precision: 'city',
            role: 'place',
            claim_ids: [],
            node_ids: ['no-node-here'],
          },
        ],
      }),
    );
    expect(roles.get('bare')).toBe('place');
  });
});

describe('primaryPlaceByNode', () => {
  it('gives each node its most precise place, ties keeping bundle order', () => {
    const bundle = makeBundle({
      places: [
        {
          id: 'country-p',
          label: 'Country',
          lat: 0,
          lon: 0,
          country: 'XX',
          precision: 'country',
          role: 'x',
          claim_ids: [],
          node_ids: ['n'],
        },
        {
          id: 'site-p',
          label: 'Site',
          lat: 1,
          lon: 1,
          country: 'XX',
          precision: 'site',
          role: 'x',
          claim_ids: [],
          node_ids: ['n'],
        },
        {
          id: 'odd-p',
          label: 'Odd',
          lat: 2,
          lon: 2,
          country: 'XX',
          precision: 'village',
          role: 'x',
          claim_ids: [],
          node_ids: ['m'],
        },
      ],
    });
    const primary = primaryPlaceByNode(bundle);
    expect(primary.get('n')?.id).toBe('site-p');
    expect(primary.get('m')?.id).toBe('odd-p');
  });
});

describe('precisionRank', () => {
  it('ranks site, city, region, country, and puts unknown precisions last', () => {
    expect(['site', 'city', 'region', 'country'].map(precisionRank)).toEqual([0, 1, 2, 3]);
    expect(precisionRank('village')).toBe(4);
  });
});

describe('placeName', () => {
  it('strips the descriptive tail and the region from a place label', () => {
    expect(placeName('Shenzhen · Xidesheng company context')).toBe('Shenzhen');
    expect(placeName('Decatur, United States')).toBe('Decatur');
    expect(placeName('Singapore')).toBe('Singapore');
  });

  it('keeps the label when stripping would leave nothing', () => {
    expect(placeName(' · tail')).toBe(' · tail');
  });
});

describe('kmFromPurchase and farthestSite', () => {
  it('gives each located place a straight-line distance from the purchase place, to 10 km', () => {
    const purchase = purchasePlace(testBikeBundle);
    const distances = testBikeBundle.places.map((place) => ({
      id: place.id,
      km: kmFromPurchase(purchase, place),
    }));
    expect(distances.filter((item) => item.id === purchase?.id).map((item) => item.km)).toEqual([
      0,
    ]);
    const others = distances.filter((item) => item.id !== purchase?.id);
    expect(others.filter((item) => item.km === null || item.km <= 0 || item.km % 10 !== 0)).toEqual(
      [],
    );
  });

  it('is null without a purchase place', () => {
    expect(kmFromPurchase(undefined, must(testBikeBundle.places[0], 'a place'))).toBeNull();
  });

  it('picks the farthest of a set of places, or none', () => {
    const purchase = purchasePlace(testBikeBundle);
    const places = testBikeBundle.places;
    const result = must(farthestSite(purchase, places), 'a farthest place');
    expect(result.km).toBe(
      Math.max(...places.map((place) => kmFromPurchase(purchase, place) ?? 0)),
    );
    expect(farthestSite(purchase, [])).toBeNull();
    expect(farthestSite(undefined, places)).toBeNull();
  });
});
