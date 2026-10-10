import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';
import { makeBundle, must } from '../test/helpers';

import { sourceKindCounts } from './sources';

describe('sourceKindCounts', () => {
  it('groups sources by kind, most common first', () => {
    const counts = sourceKindCounts(testBikeBundle);
    const total = counts.reduce((sum, item) => sum + item.count, 0);
    expect(total).toBe(testBikeBundle.sources.length);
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
    });
    expect(sourceKindCounts(bundle).map((item) => item.kind)).toEqual(['retailer', 'manufacturer']);
  });
});
