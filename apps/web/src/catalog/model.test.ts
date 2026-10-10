import { describe, expect, it } from 'vitest';

import { testBikeEntry, testKettleEntry } from '../test/fixtures/catalog';

import {
  categoryCounts,
  fieldNote,
  filterEntries,
  groupEntries,
  numberPlate,
  publishedEntries,
  queryHref,
  readQuery,
  revisedOf,
  summaryOf,
  UNCATEGORISED,
  viewBoxOf,
} from './model';

describe('catalog model', () => {
  it('orders numbered studies by number, and puts an unnumbered one first, as the builder does', () => {
    const unnumbered = { ...testKettleEntry, id: 'legacy', number: undefined };
    const ordered = publishedEntries([testBikeEntry, testKettleEntry, unnumbered]);
    expect(ordered.map((entry) => entry.id)).toEqual(['legacy', 'test-kettle', 'test-bike']);
  });

  it('prints the number and the field-note label, and none for a study without one', () => {
    expect(numberPlate(testBikeEntry)).toBe('099');
    expect(numberPlate(testKettleEntry)).toBe('098');
    expect(fieldNote(testBikeEntry)).toBe('Field note 099');
    const legacy = { ...testBikeEntry, number: undefined };
    expect(numberPlate(legacy)).toBeNull();
    expect(fieldNote(legacy)).toBeNull();
  });

  it('falls back to the subtitle and the research date for a study from schema 2.0', () => {
    const legacy = {
      ...testBikeEntry,
      schema_version: '2.0' as const,
      summary: undefined,
      revised_at: undefined,
    };
    expect(summaryOf(legacy)).toBe(testBikeEntry.subtitle);
    expect(revisedOf(legacy)).toBe(testBikeEntry.researched_at);
    expect(summaryOf(testBikeEntry)).toBe(testBikeEntry.summary);
  });

  it('gives the illustration its view box from the catalog, or a 7 by 4 box when the catalog gives none', () => {
    expect(viewBoxOf(testBikeEntry)).toEqual(testBikeEntry.illustration_view_box);
    const older = { ...testBikeEntry, illustration_view_box: undefined };
    expect(viewBoxOf(older)).toEqual([1400, 800]);
  });

  it('counts the studies in each category, by name', () => {
    expect(categoryCounts([testBikeEntry, testKettleEntry, testKettleEntry])).toEqual([
      { name: 'Electric kettle', count: 2 },
      { name: 'Fictional test object', count: 1 },
    ]);
  });

  it('reads the query from the address, ignoring a category the catalog does not have', () => {
    const categories = ['Electric kettle', 'Fictional test object'];
    expect(readQuery('?category=Electric%20kettle&q=heat&sort=revised', categories)).toEqual({
      category: 'Electric kettle',
      text: 'heat',
      sort: 'revised',
    });
    expect(readQuery('?category=Trail%20shoe&sort=other', categories)).toEqual({
      category: null,
      text: '',
      sort: 'number',
    });
  });

  it('writes the query back, keeps other parameters, and leaves defaults out', () => {
    const query = { category: 'Electric kettle', text: 'heat', sort: 'revised' as const };
    expect(queryHref('/', '?record=1&q=old', query)).toBe(
      '/?record=1&category=Electric+kettle&q=heat&sort=revised',
    );
    expect(queryHref('/', '?category=x', { category: null, text: '  ', sort: 'number' })).toBe('/');
  });

  it('filters by category, by words of a search that must all match, and orders by revision', () => {
    const kettle = { ...testKettleEntry, revised_at: '2026-06-01T09:00:00Z' };
    const bike = { ...testBikeEntry, revised_at: '2026-02-01T09:00:00Z' };
    const all = [bike, kettle];
    expect(
      filterEntries(all, { category: 'Electric kettle', text: '', sort: 'number' }).map(
        (e) => e.id,
      ),
    ).toEqual(['test-kettle']);
    expect(
      filterEntries(all, { category: null, text: 'fictional frame', sort: 'number' }).map(
        (e) => e.id,
      ),
    ).toEqual(['test-bike']);
    expect(
      filterEntries(all, { category: null, text: 'kettle nosuchword', sort: 'number' }),
    ).toEqual([]);
    expect(
      filterEntries(all, { category: null, text: '', sort: 'revised' }).map((e) => e.id),
    ).toEqual(['test-kettle', 'test-bike']);
  });

  it('groups studies by category in the order they arrive, and names a study without one', () => {
    const uncategorised = { ...testBikeEntry, id: 'loose', category: undefined };
    const groups = groupEntries([testKettleEntry, uncategorised, { ...testKettleEntry, id: 'k2' }]);
    expect(groups.map((group) => [group.name, group.entries.length])).toEqual([
      ['Electric kettle', 2],
      [UNCATEGORISED, 1],
    ]);
  });
});
