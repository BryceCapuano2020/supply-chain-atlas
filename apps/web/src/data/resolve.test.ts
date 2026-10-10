import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';
import { makeBundle } from '../test/helpers';

import { indexBundle, resolve, unique } from './resolve';

describe('indexBundle', () => {
  it('maps every collection by id', () => {
    const index = indexBundle(testBikeBundle);
    expect(index.nodes.get('frame')?.id).toBe('frame');
    expect(index.claims.get('c-frame-spec')?.id).toBe('c-frame-spec');
    expect(index.sources.size).toBe(testBikeBundle.sources.length);
    expect(index.snapshots.size).toBe(testBikeBundle.snapshots.length);
    expect(index.places.size).toBe(testBikeBundle.places.length);
  });

  it('returns undefined for ids that are not in the bundle', () => {
    expect(indexBundle(testBikeBundle).nodes.get('no-such-node')).toBeUndefined();
  });

  it('builds the index once per bundle object and reuses it', () => {
    const bundle = makeBundle();
    expect(indexBundle(bundle)).toBe(indexBundle(bundle));
  });
});

describe('resolve', () => {
  it('keeps the order of the ids and drops unknown ones', () => {
    const lookup = new Map([
      ['a', 1],
      ['b', 2],
    ]);
    expect(resolve(['b', 'missing', 'a'], lookup)).toEqual([2, 1]);
    expect(resolve([], lookup)).toEqual([]);
  });
});

describe('unique', () => {
  it('keeps the first occurrence of each value', () => {
    expect(unique(['x', 'y', 'x', 'z', 'y'])).toEqual(['x', 'y', 'z']);
  });
});
