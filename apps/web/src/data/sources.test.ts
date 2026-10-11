import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';
import { makeBundle, makeClaim, must } from '../test/helpers';

import { sourceKindCounts } from './sources';

describe('sourceKindCounts', () => {
  it('groups sources by kind, most common first', () => {
    const counts = sourceKindCounts(testBikeBundle);
    const total = counts.reduce((sum, item) => sum + item.count, 0);
    const used = new Set(
      testBikeBundle.claims.flatMap((claim) =>
        claim.citations.map((citation) => citation.source_id),
      ),
    );
    expect(total).toBe(used.size);
    for (let index = 1; index < counts.length; index += 1) {
      expect(must(counts[index - 1], 'a kind').count).toBeGreaterThanOrEqual(
        must(counts[index], 'a kind').count,
      );
    }
  });

  it('keeps kinds in the order they first appear when counts tie', () => {
    const base = must(testBikeBundle.sources[0], 'a source');
    const bundle = makeBundle({
      sources: [
        { ...base, id: 'a', kind: 'retailer' },
        { ...base, id: 'b', kind: 'manufacturer' },
      ],
      claims: [
        makeClaim({
          id: 'a-claim',
          citations: [{ source_id: 'a', snapshot_id: 'a-snapshot', locator: 'x', quote: 'a' }],
        }),
        makeClaim({
          id: 'b-claim',
          citations: [{ source_id: 'b', snapshot_id: 'b-snapshot', locator: 'x', quote: 'b' }],
        }),
      ],
    });
    expect(sourceKindCounts(bundle).map((item) => item.kind)).toEqual(['retailer', 'manufacturer']);
  });

  it('does not count sources that no statement cites', () => {
    const orphan = {
      ...must(testBikeBundle.sources[0], 'a source'),
      id: 'orphan',
      kind: 'government' as const,
    };
    const bundle = makeBundle({ sources: [...testBikeBundle.sources, orphan] });
    expect(sourceKindCounts(bundle).some((item) => item.kind === 'government')).toBe(false);
  });
});
