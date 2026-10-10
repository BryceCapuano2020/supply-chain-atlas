import type { MakerRecord, PlaceRecord, RegistryIndex } from '../../contract/types';

/**
 * TEST FIXTURE. Not product data. Every maker and place is fictional. The two fixture items share the
 * first maker (its record names the bike's "Test Cycle Co." as an alias) and the one place, so the
 * cross-item behaviour of the registry can be tested. test-registry.json is this object as JSON, kept
 * in sync by src/test/fixture-sync.node.test.ts, so the Python cross-catalogue check can read it.
 */
export const testMakers: MakerRecord[] = [
  {
    id: 'mk-test-element-works',
    label: 'Test Element Works',
    kind: 'company',
    aliases: ['Test Cycle Co.'],
    country: 'DE',
  },
  {
    id: 'mk-test-body-moulders',
    label: 'Test Body Moulders',
    kind: 'company',
    aliases: [],
    country: null,
  },
];

export const testPlaces: PlaceRecord[] = [
  {
    id: 'pl-test-hq',
    label: 'Test City, Norway',
    lat: 59.9139,
    lon: 10.7522,
    country: 'NO',
    precision: 'city',
    coordinate_note: 'City-centre marker for the fixture only.',
  },
];

/** The registry index the two fixture studies would produce (scripts/sync_products.py). */
export const testRegistryIndex: RegistryIndex = {
  makers: {
    'mk-test-body-moulders': ['test-kettle'],
    'mk-test-element-works': ['test-bike', 'test-kettle'],
  },
  places: {
    'pl-test-hq': ['test-bike', 'test-kettle'],
  },
};
