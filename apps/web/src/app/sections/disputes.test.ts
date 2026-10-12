import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';
import { makeBundle, makeClaim, must } from '../../test/helpers';

import {
  cellsForColumn,
  conflictComponents,
  countWord,
  disputeMatrix,
  disputesForPart,
  MAX_DISPUTE_COLUMNS,
  statusSentence,
} from './disputes';

import type { Bundle, Source } from '../../contract/types';

function source(id: string, publisher: string, title: string): Source {
  return {
    id,
    title,
    publisher,
    url: `https://example.test/${id}`,
    kind: 'retailer',
    retrieved_at: '2026-01-15T09:00:00Z',
  };
}

const SHOP = source('src-shop', 'Test Shop (listing page)', 'Shop listing');
const CATALOG = source('src-catalog', 'Test Catalogue Co.', 'Spring catalogue');
const REVIEW = source('src-review', 'Test Review', 'Frame review');

/** A claim about the frame, citing one source. */
function frameClaim(id: string, sourceId: string, value: string, conflicts: string[] = []) {
  return makeClaim({
    id,
    subject_id: 'frame',
    predicate: 'material',
    value,
    conflicts_with: conflicts,
    citations: [
      {
        source_id: sourceId,
        snapshot_id: `snap-${sourceId}`,
        locator: 'specification',
        quote: 'quoted text',
      },
    ],
  });
}

/** The fixture bundle with the given sources and claims, and the snapshots their citations name. */
function disputed(sources: Source[], claims: ReturnType<typeof frameClaim>[]): Bundle {
  return makeBundle({
    sources: [...testBikeBundle.sources, ...sources],
    snapshots: sources.map((item) => ({
      id: `snap-${item.id}`,
      source_id: item.id,
      original_url: item.url,
      capture_method: 'fixture',
      retrieved_at: item.retrieved_at,
      content: 'quoted text',
      sha256: 'a'.repeat(64),
    })),
    claims: [...testBikeBundle.claims, ...claims],
  });
}

describe('conflictComponents', () => {
  it('returns nothing when no claim conflicts with another', () => {
    expect(conflictComponents(testBikeBundle)).toEqual([]);
  });

  it('joins a mirrored pair into one group', () => {
    const bundle = disputed(
      [SHOP, CATALOG],
      [
        frameClaim('a', 'src-shop', 'Alloy', ['b']),
        frameClaim('b', 'src-catalog', 'Carbon', ['a']),
      ],
    );
    expect(conflictComponents(bundle)).toEqual([['a', 'b']]);
  });

  it('joins a chain of conflicts into one group, whatever the order of the links', () => {
    const bundle = disputed(
      [SHOP, CATALOG, REVIEW],
      [
        frameClaim('a', 'src-shop', 'Alloy', ['b']),
        frameClaim('b', 'src-catalog', 'Carbon', ['c']),
        frameClaim('c', 'src-review', 'Steel'),
      ],
    );
    expect(conflictComponents(bundle)).toEqual([['a', 'b', 'c']]);
  });

  it('keeps separate disputes apart, and ignores self links and unknown ids', () => {
    const bundle = disputed(
      [SHOP, CATALOG],
      [
        frameClaim('a', 'src-shop', 'Alloy', ['a', 'missing']),
        frameClaim('b', 'src-catalog', 'Carbon'),
        frameClaim('c', 'src-catalog', 'Steel', ['b']),
        frameClaim('d', 'src-shop', 'Titanium', ['e']),
        frameClaim('e', 'src-catalog', 'Bamboo', ['d']),
      ],
    );
    expect(conflictComponents(bundle)).toEqual([
      ['b', 'c'],
      ['d', 'e'],
    ]);
  });
});

describe('statusSentence', () => {
  it('states the listings and the values in words, capitalised', () => {
    expect(statusSentence(3, 2)).toBe('Three listings, two values');
    expect(statusSentence(2, 2)).toBe('Two listings, two values');
    expect(statusSentence(2, 1)).toBe('Two listings, one value');
    expect(statusSentence(1, 1)).toBe('One listing, one value');
  });

  it('keeps digits beyond twelve', () => {
    expect(countWord(13)).toBe('13');
    expect(statusSentence(13, 2)).toBe('13 listings, two values');
  });
});

describe('disputeMatrix', () => {
  it('has no rows or columns when nothing conflicts', () => {
    expect(disputeMatrix(testBikeBundle)).toEqual({ columns: [], rows: [] });
  });

  it('makes one row for a mirrored pair, with each source as a column', () => {
    const bundle = disputed(
      [SHOP, CATALOG],
      [
        frameClaim('a', 'src-shop', 'Toray T-700', ['b']),
        frameClaim('b', 'src-catalog', 'Toray T800', ['a']),
      ],
    );
    const matrix = disputeMatrix(bundle);
    expect(matrix.rows).toHaveLength(1);
    const [row] = matrix.rows;
    expect(row?.label).toBe('Frame');
    expect(row?.predicate).toBe('material');
    expect(row?.listings).toBe(2);
    expect(row?.values).toBe(2);
    expect(row?.status).toBe('Two listings, two values');
    expect(row?.comparison).toBe('same-build');
    expect(row?.overflow).toEqual([]);
    expect(matrix.columns.map((column) => column.publisher)).toEqual([
      'Test Shop',
      'Test Catalogue Co.',
    ]);
    expect(matrix.columns[0]?.document).toBe('Shop listing');
  });

  it('shows an other-unit value with the published baseline and omits a false one-value dispute', () => {
    const bundle = disputed(
      [SHOP, CATALOG],
      [
        frameClaim('a', 'src-shop', 'C45', ['b']),
        { ...frameClaim('b', 'src-catalog', 'C50', ['a']), scope: 'other_units' },
      ],
    );
    const rows = disputeMatrix(bundle).rows;
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect(row?.cells.map((cell) => cell.claim.id)).toEqual(['a', 'b']);
    expect(row?.comparison).toBe('other-build');
    expect(row?.status).toBe('Two listings, two values');
  });

  it('does not create a same-build disagreement when identical current values only compare with a variant', () => {
    const bundle = disputed(
      [SHOP, CATALOG, REVIEW],
      [
        frameClaim('current-a', 'src-shop', 'C45', ['current-b', 'variant']),
        frameClaim('current-b', 'src-catalog', ' c45  ', ['current-a', 'variant']),
        {
          ...frameClaim('variant', 'src-review', 'C50', ['current-a', 'current-b']),
          scope: 'other_units',
        },
      ],
    );
    const rows = disputeMatrix(bundle).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.comparison).toBe('other-build');
    expect(rows[0]?.cells.map((cell) => cell.claim.id)).toEqual([
      'current-a',
      'current-b',
      'variant',
    ]);
    expect(rows[0]?.values).toBe(2);
    expect(rows[0]?.status).toBe('Three listings, two values');
  });

  it('keeps a genuine same-build disagreement separate from company-context records', () => {
    const bundle = disputed(
      [SHOP, CATALOG],
      [
        frameClaim('a', 'src-shop', 'T700', ['b', 'c']),
        frameClaim('b', 'src-catalog', 'T800', ['a', 'c']),
        { ...frameClaim('c', 'src-catalog', 'CFRP', ['a', 'b']), scope: 'company_context' },
      ],
    );
    const rows = disputeMatrix(bundle).rows;
    const sameBuild = rows.find((row) => row.comparison === 'same-build');
    const context = rows.find((row) => row.comparison === 'context');
    expect(sameBuild?.cells.map((cell) => cell.claim.id)).toEqual(['a', 'b']);
    expect(context?.cells.map((cell) => cell.claim.id)).toEqual(['a', 'b', 'c']);
  });

  it('labels contextual rows separately from other-unit variants', () => {
    const bundle = disputed(
      [SHOP, CATALOG],
      [
        frameClaim('a', 'src-shop', 'C45', ['b', 'c']),
        { ...frameClaim('b', 'src-catalog', 'C50', ['a']), scope: 'other_units' },
        { ...frameClaim('c', 'src-catalog', 'Carbon', ['a']), scope: 'industry_context' },
      ],
    );
    const rows = disputeMatrix(bundle).rows;
    expect(rows.map((row) => row.comparison).sort()).toEqual(['context', 'other-build']);
  });

  it('collapses a chain of conflicts into one row with every statement in it', () => {
    const bundle = disputed(
      [SHOP, CATALOG, REVIEW],
      [
        frameClaim('a', 'src-shop', 'Alloy', ['b']),
        frameClaim('b', 'src-catalog', 'Carbon', ['c']),
        frameClaim('c', 'src-review', 'Steel'),
      ],
    );
    const matrix = disputeMatrix(bundle);
    expect(matrix.rows).toHaveLength(1);
    expect(matrix.rows[0]?.cells.map((cell) => cell.claim.id)).toEqual(['a', 'b', 'c']);
    expect(matrix.rows[0]?.status).toBe('Three listings, three values');
  });

  it('does not treat case or whitespace differences as a published-build disagreement', () => {
    const bundle = disputed(
      [SHOP, CATALOG],
      [
        frameClaim('a', 'src-shop', 'Toray T-700', ['b']),
        frameClaim('b', 'src-catalog', '  toray t-700 ', ['a']),
      ],
    );
    expect(disputeMatrix(bundle)).toEqual({ columns: [], rows: [] });
  });

  it('shows a source that is silent about a part as an empty column for that row', () => {
    const bundle = disputed(
      [SHOP, CATALOG, REVIEW],
      [
        frameClaim('a', 'src-shop', 'Alloy', ['b']),
        frameClaim('b', 'src-catalog', 'Carbon'),
        makeClaim({
          id: 'wheel',
          subject_id: 'wheelset',
          predicate: 'rim',
          value: 'Alloy rim',
          conflicts_with: ['wheel-b'],
          citations: [
            {
              source_id: 'src-review',
              snapshot_id: 'snap-src-review',
              locator: 'x',
              quote: 'quoted',
            },
          ],
        }),
        makeClaim({
          id: 'wheel-b',
          subject_id: 'wheelset',
          predicate: 'rim',
          value: 'Carbon rim',
          conflicts_with: ['wheel'],
          citations: [
            { source_id: 'src-shop', snapshot_id: 'snap-src-shop', locator: 'x', quote: 'quoted' },
          ],
        }),
      ],
    );
    const matrix = disputeMatrix(bundle);
    const frame = matrix.rows.find((row) => row.subjectId === 'frame');
    expect(frame).toBeDefined();
    const review = matrix.columns.find((column) => column.sourceId === 'src-review');
    expect(review).toBeDefined();
    const frameRow = must(frame, 'the frame row');
    expect(cellsForColumn(frameRow, 'src-review')).toEqual([]);
    expect(cellsForColumn(frameRow, 'src-shop')).toHaveLength(1);
  });

  it('orders the rows by the widest dispute first', () => {
    const bundle = disputed(
      [SHOP, CATALOG, REVIEW],
      [
        makeClaim({
          id: 'w1',
          subject_id: 'wheelset',
          predicate: 'rim',
          value: 'A',
          conflicts_with: ['w2'],
          citations: [
            { source_id: 'src-shop', snapshot_id: 'snap-src-shop', locator: 'x', quote: 'quoted' },
          ],
        }),
        makeClaim({
          id: 'w2',
          subject_id: 'wheelset',
          predicate: 'rim',
          value: 'B',
          conflicts_with: ['w1', 'w3'],
          citations: [
            {
              source_id: 'src-catalog',
              snapshot_id: 'snap-src-catalog',
              locator: 'x',
              quote: 'quoted',
            },
          ],
        }),
        makeClaim({
          id: 'w3',
          subject_id: 'wheelset',
          predicate: 'rim',
          value: 'C',
          conflicts_with: ['w2'],
          citations: [
            {
              source_id: 'src-review',
              snapshot_id: 'snap-src-review',
              locator: 'x',
              quote: 'quoted',
            },
          ],
        }),
        frameClaim('a', 'src-shop', 'Alloy', ['b']),
        frameClaim('b', 'src-catalog', 'Carbon'),
      ],
    );
    const matrix = disputeMatrix(bundle);
    expect(matrix.rows.map((row) => row.subjectId)).toEqual(['wheelset', 'frame']);
    expect(matrix.rows[0]?.listings).toBe(3);
  });

  it('shows at most five source columns and keeps the rest in the row overflow', () => {
    const extra = Array.from({ length: MAX_DISPUTE_COLUMNS + 1 }, (_, position) =>
      source(`src-extra-${position}`, `Extra publisher ${position}`, `Extra ${position}`),
    );
    const claims = [
      ...extra
        .slice(0, MAX_DISPUTE_COLUMNS)
        .map((item, position) =>
          frameClaim(`x${position}`, item.id, `value ${position}`, ['x-last']),
        ),
      frameClaim('x-last', extra[MAX_DISPUTE_COLUMNS]?.id ?? 'src-extra-5', 'value last', [
        'x0',
        'x1',
        'x2',
        'x3',
        'x4',
      ]),
    ];
    const matrix = disputeMatrix(disputed(extra, claims));
    expect(matrix.columns).toHaveLength(MAX_DISPUTE_COLUMNS);
    expect(matrix.rows[0]?.overflow.map((cell) => cell.claim.id)).toEqual(['x-last']);
  });

  it('finds the disputes of one part', () => {
    const bundle = disputed(
      [SHOP, CATALOG],
      [
        frameClaim('a', 'src-shop', 'Alloy', ['b']),
        frameClaim('b', 'src-catalog', 'Carbon', ['a']),
      ],
    );
    const matrix = disputeMatrix(bundle);
    expect(disputesForPart(matrix, 'frame')).toHaveLength(1);
    expect(disputesForPart(matrix, 'wheelset')).toEqual([]);
  });

  it('shows a comparison involving two parts in both part dossiers', () => {
    const matrix = disputeMatrix(
      disputed(
        [SHOP, CATALOG],
        [
          frameClaim('frame-value', 'src-shop', 'Carbon', ['wheel-value']),
          {
            ...frameClaim('wheel-value', 'src-catalog', 'Aluminium', ['frame-value']),
            subject_id: 'wheelset',
          },
        ],
      ),
    );
    expect(matrix.rows).toHaveLength(1);
    expect(disputesForPart(matrix, 'frame')).toEqual(matrix.rows);
    expect(disputesForPart(matrix, 'wheelset')).toEqual(matrix.rows);
    expect(disputesForPart(matrix, 'tires')).toEqual([]);
  });
});

describe('a conflict across predicates', () => {
  it('is one explicit row labelled with both predicates, not two one-sided rows', () => {
    const bundle = disputed(
      [SHOP, CATALOG],
      [
        frameClaim('mat', 'src-shop', 'Carbon', ['listing']),
        {
          ...frameClaim('listing', 'src-catalog', 'Sold in 2026', ['mat']),
          predicate: 'purchase_report',
        },
      ],
    );
    const matrix = disputeMatrix(bundle);
    const mixed = matrix.rows.filter((row) => row.cells.some((cell) => cell.claim.id === 'mat'));
    expect(mixed).toHaveLength(1);
    const row = mixed[0];
    expect(row?.cells.map((cell) => cell.claim.id).sort()).toEqual(['listing', 'mat']);
    expect(row?.predicate).toBe('material and purchase_report');
    expect(row?.status).toBe('Two listings, two values');
    // The part's own dispute list shows the same single row, so the disagreement is shown once.
    expect(disputesForPart(matrix, 'frame')).toHaveLength(1);
  });

  it('keeps a conflict within one predicate as its own row, as before', () => {
    const bundle = disputed(
      [SHOP, CATALOG],
      [
        frameClaim('a', 'src-shop', 'Alloy', ['b']),
        frameClaim('b', 'src-catalog', 'Carbon', ['a']),
      ],
    );
    const matrix = disputeMatrix(bundle);
    expect(matrix.rows).toHaveLength(1);
    expect(matrix.rows[0]?.predicate).toBe('material');
  });
});
