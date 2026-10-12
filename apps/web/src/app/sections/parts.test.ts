import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';
import { testKettleBundle } from '../../test/fixtures/kettle';
import { makeBundle } from '../../test/helpers';

import {
  DEFAULT_PART_SORT,
  filterParts,
  nextPartSort,
  partFiltersForRows,
  partRows,
  sortParts,
  type PartRow,
} from './parts';

describe('partRows', () => {
  it('lists every component in bundle order, with its number, hero flag and listed value', () => {
    const rows = partRows(testBikeBundle);
    expect(rows.map((row) => [row.number, row.id, row.label])).toEqual([
      [1, 'frame', 'Frame'],
      [2, 'wheelset', 'Wheelset'],
    ]);
    expect(rows.map((row) => row.hero)).toEqual([true, true]);
    expect(rows[0]?.listedAs).toBe('6061 aluminium alloy');
  });

  it('counts the evidence behind each part by tier and its open questions', () => {
    const [frame, wheelset] = partRows(testBikeBundle);
    expect(frame?.counts.cited).toBeGreaterThan(0);
    expect(frame?.open).toBe(0);
    expect(wheelset?.open).toBe(1);
    expect(wheelset?.counts.probable).toBeGreaterThan(0);
  });

  it('names the makers upstream of a part from its chain, and names none when there are none', () => {
    const bundle = makeBundle({
      edges: [
        ...testBikeBundle.edges,
        {
          id: 'e-makes',
          source: 'test_cycle',
          target: 'frame',
          relationship: 'makes',
          claim_ids: ['c-company'],
        },
      ],
    });
    const [frame, wheelset] = partRows(bundle);
    expect(frame?.makers).toEqual(['Test Cycle Co.']);
    expect(wheelset?.makers).toEqual([]);
  });

  it('gives a part with no listed value a null listed-as', () => {
    const bundle = makeBundle({
      claims: testBikeBundle.claims.filter((claim) => claim.subject_id !== 'wheelset'),
    });
    const wheelset = partRows(bundle).find((row) => row.id === 'wheelset');
    expect(wheelset?.listedAs).toBeNull();
  });

  it('reads the kettle fixture the same way: its own five parts, numbered from one', () => {
    const rows = partRows(testKettleBundle);
    expect(rows.map((row) => row.label)).toEqual([
      'Heating element',
      'Body',
      'Lid',
      'Cord',
      'Switch',
    ]);
    const heating = rows.find((row) => row.id === 'heating_element');
    expect(heating?.makers).toEqual(['Test Element Works']);
    expect(heating?.hero).toBe(true);
    expect(rows.find((row) => row.id === 'lid')?.hero).toBe(false);
  });
});

describe('partFiltersForRows', () => {
  it('omits the factory filter when it would show the same parts as in-depth research', () => {
    expect(partFiltersForRows(partRows(testKettleBundle)).map((filter) => filter.id)).toEqual([
      'all',
      'examined',
    ]);
  });
});

describe('filterParts', () => {
  const rows = partRows(testKettleBundle);

  it('keeps every row for an empty search and the All filter', () => {
    expect(filterParts(rows, '  ', 'all')).toHaveLength(rows.length);
  });

  it('matches every word of the search, case-blind, against label, value and maker', () => {
    expect(filterParts(rows, 'element', 'all').map((row) => row.id)).toEqual(['heating_element']);
    expect(filterParts(rows, 'WORKS', 'all').map((row) => row.id)).toEqual(['heating_element']);
    expect(filterParts(rows, 'element works', 'all').map((row) => row.id)).toEqual([
      'heating_element',
    ]);
    expect(filterParts(rows, 'element moulders', 'all')).toEqual([]);
  });

  it('filters by research coverage rather than claim counts', () => {
    const examined = filterParts(rows, '', 'examined');
    expect(examined.length).toBeGreaterThan(0);
    expect(examined.every((row) => row.hero)).toBe(true);
    const unresolved = filterParts(rows, '', 'factory');
    expect(unresolved.every((row) => row.factory === 'Unconfirmed')).toBe(true);
  });
});

describe('sortParts', () => {
  const base = (id: string, number: number, label: string, open: number): PartRow => ({
    id,
    number,
    label,
    hero: false,
    listedAs: null,
    makers: [],
    brands: [],
    counts: { cited: 0, probable: 0 },
    open,
    claimIds: [],
    factory: 'Not researched',
    materials: 'Not recorded',
    search: label.toLowerCase(),
  });
  const rows = [base('c', 3, 'Crank', 1), base('a', 1, 'Axle', 4), base('b', 2, 'Brake', 4)];

  it('sorts by number by default, ascending', () => {
    expect(sortParts(rows, DEFAULT_PART_SORT).map((row) => row.id)).toEqual(['a', 'b', 'c']);
  });

  it('sorts by part label both ways', () => {
    expect(
      sortParts(rows, { key: 'label', direction: 'ascending' }).map((row) => row.label),
    ).toEqual(['Axle', 'Brake', 'Crank']);
    expect(
      sortParts(rows, { key: 'label', direction: 'descending' }).map((row) => row.label),
    ).toEqual(['Crank', 'Brake', 'Axle']);
  });

  it('sorts by open questions, keeping number order for ties', () => {
    expect(sortParts(rows, { key: 'open', direction: 'descending' }).map((row) => row.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(sortParts(rows, { key: 'open', direction: 'ascending' }).map((row) => row.id)).toEqual([
      'c',
      'a',
      'b',
    ]);
  });

  it('does not change the rows it is given', () => {
    const before = rows.map((row) => row.id);
    sortParts(rows, { key: 'label', direction: 'descending' });
    expect(rows.map((row) => row.id)).toEqual(before);
  });
});

describe('nextPartSort', () => {
  it('starts a new column ascending, and open questions most first', () => {
    expect(nextPartSort(DEFAULT_PART_SORT, 'label')).toEqual({
      key: 'label',
      direction: 'ascending',
    });
    expect(nextPartSort(DEFAULT_PART_SORT, 'open')).toEqual({
      key: 'open',
      direction: 'descending',
    });
  });

  it('flips the direction of the active column', () => {
    expect(nextPartSort({ key: 'label', direction: 'ascending' }, 'label')).toEqual({
      key: 'label',
      direction: 'descending',
    });
    expect(nextPartSort({ key: 'open', direction: 'descending' }, 'open')).toEqual({
      key: 'open',
      direction: 'ascending',
    });
  });
});
