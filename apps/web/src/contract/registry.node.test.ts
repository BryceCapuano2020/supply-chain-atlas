import { describe, expect, it } from 'vitest';

import { testKettleBundle } from '../test/fixtures/kettle';
import { testMakers, testPlaces, testRegistryIndex } from '../test/fixtures/registry';

import { parseJsonText, parseMakerRecords, parsePlaceRecords, parseRegistryIndex } from './schema';
import { validateBundle } from './validate';

describe('the registry in the reader', () => {
  it('reads the fixture maker and place records', () => {
    expect(parseMakerRecords(testMakers)).toHaveLength(2);
    expect(parsePlaceRecords(testPlaces)).toHaveLength(1);
  });

  it('refuses a maker record whose id is not a maker id', () => {
    const bad = [{ ...testMakers[0], id: 'xds' }];
    expect(() => parseMakerRecords(bad)).toThrow(/maker id/);
  });

  it('refuses a place record whose note has no full stop', () => {
    const bad = [{ ...testPlaces[0], coordinate_note: 'No full stop' }];
    expect(() => parsePlaceRecords(bad)).toThrow(/full stop/);
  });

  it('reads the registry index the sync writes', () => {
    expect(parseRegistryIndex(testRegistryIndex)).toEqual(testRegistryIndex);
    expect(() => parseRegistryIndex({ makers: {}, places: {}, extra: 1 })).toThrow();
  });

  it('accepts a shared alias on the fixture maker, and the fixture studies pass', () => {
    expect(testMakers[0]?.aliases).toContain('Test Cycle Co.');
    expect(validateBundle(testKettleBundle)).toEqual([]);
  });
});

describe('parseJsonText, the reader the app uses for bundles and the catalogue', () => {
  it('refuses a catalog number written as a float, which JSON.parse would otherwise read as 1', () => {
    expect(() => parseJsonText('{"number":1.0}')).toThrow(/integer/);
    expect(() => parseJsonText('{"number":1e3}')).toThrow(/integer/);
  });

  it('reads a catalog number written as an integer', () => {
    expect(parseJsonText('{"number":1}')).toEqual({ number: 1 });
  });

  it('refuses a text that holds a lone surrogate', () => {
    expect(() => parseJsonText('{"title":"a\\ud800b"}')).toThrow(/lone surrogate/);
    expect(parseJsonText('{"title":"a\\ud83d\\ude00b"}')).toEqual({ title: 'a\u{1F600}b' });
  });
});
