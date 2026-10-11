import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { indexBundle } from '../../data';
import { testBikeBundle } from '../../test/fixtures/bundle';
import { testKettleBundle } from '../../test/fixtures/kettle';

import { makerCell, partRows } from './parts';

import type { Bundle } from '../../contract/types';

const HERE = dirname(fileURLToPath(import.meta.url));

const realBundle = JSON.parse(
  readFileSync(resolve(HERE, '../../../../../data/products/xlab-rs7/bundle.json'), 'utf8'),
) as Bundle;

describe('the Maker cell', () => {
  it('names the makers, then the brand on a listing, and says "not named" only when no company is linked', () => {
    expect(makerCell({ makers: ['Maker A', 'Maker B'], brands: [] })).toEqual({
      text: 'Maker A and Maker B',
      named: true,
    });
    expect(makerCell({ makers: [], brands: ['Brand A'] })).toEqual({
      text: 'Brand A (brand named on the listing)',
      named: true,
    });
    expect(makerCell({ makers: [], brands: ['Brand A', 'Brand B'] })).toEqual({
      text: 'Brand A and Brand B (brands named on the listing)',
      named: true,
    });
    expect(makerCell({ makers: [], brands: [] })).toEqual({
      text: 'Manufacturer not recorded',
      named: false,
    });
  });
});

describe.each([
  ['the real study', realBundle],
  ['the test bike fixture', testBikeBundle],
  ['the test kettle fixture', testKettleBundle],
])('the Maker column of %s', (_name, bundle) => {
  it('says "Manufacturer not recorded" only where no actor is linked to the part by any edge', () => {
    const index = indexBundle(bundle);
    const offenders = partRows(bundle)
      .filter((row) => makerCell(row).text === 'Manufacturer not recorded')
      .filter((row) =>
        bundle.edges.some(
          (edge) =>
            (edge.source === row.id || edge.target === row.id) &&
            index.nodes.get(edge.source === row.id ? edge.target : edge.source)?.kind === 'actor',
        ),
      )
      .map((row) => row.label);
    expect(offenders).toEqual([]);
  });
});

describe('the Maker column of the real study', () => {
  const cells = Object.fromEntries(
    partRows(realBundle).map((row) => [row.id, makerCell(row).text]),
  );

  it('names the brand of the parts whose listing names one, and no maker', () => {
    expect(cells.tires).toBe('Branta (brand named on the listing)');
    expect(cells.fork).toBe('XDS (brand named on the listing)');
    expect(cells.brakes).toBe('Shimano (brand named on the listing)');
  });

  it('qualifies the frame manufacturer’s company-wide claim', () => {
    expect(cells.frame).toBe('XDS (Xidesheng) (maker of this part unconfirmed)');
  });
});
