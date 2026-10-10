import { describe, expect, it } from 'vitest';

import { testRegistryIndex } from '../test/fixtures/registry';

import { studiesForMaker, studiesForPlace } from './registry';

describe('studiesForMaker and studiesForPlace', () => {
  it('lists the studies that name a maker, in the index order', () => {
    expect(studiesForMaker(testRegistryIndex, 'mk-test-element-works')).toEqual([
      'test-bike',
      'test-kettle',
    ]);
  });

  it('gives a maker that one study names only that study', () => {
    expect(studiesForMaker(testRegistryIndex, 'mk-test-body-moulders')).toEqual(['test-kettle']);
  });

  it('gives no studies for an id the index does not hold, and does not read inherited keys', () => {
    expect(studiesForMaker(testRegistryIndex, 'mk-nobody')).toEqual([]);
    expect(studiesForMaker(testRegistryIndex, 'constructor')).toEqual([]);
    expect(studiesForPlace(testRegistryIndex, 'pl-nowhere')).toEqual([]);
  });

  it('returns a copy, so a caller cannot change the index', () => {
    const names = studiesForMaker(testRegistryIndex, 'mk-test-element-works');
    names.push('x');
    expect(studiesForMaker(testRegistryIndex, 'mk-test-element-works')).toEqual([
      'test-bike',
      'test-kettle',
    ]);
  });

  it('lists the one shared place for both fixture studies', () => {
    expect(studiesForPlace(testRegistryIndex, 'pl-test-hq')).toEqual(['test-bike', 'test-kettle']);
  });
});
