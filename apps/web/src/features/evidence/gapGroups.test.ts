import { describe, expect, it } from 'vitest';
import { testBikeBundle } from '../../test/fixtures/bundle';
import { groupGaps, WHOLE_PRODUCT_LABEL } from './gapGroups';

describe('groupGaps', () => {
  it('puts every gap in exactly one group', () => {
    const groups = groupGaps(testBikeBundle);
    const grouped = groups.flatMap((group) => group.gaps.map((gap) => gap.id));
    expect(grouped.sort()).toEqual(testBikeBundle.gaps.map((gap) => gap.id).sort());
  });

  it('orders groups largest first, then by label', () => {
    const groups = groupGaps(testBikeBundle);
    for (let index = 1; index < groups.length; index += 1) {
      const before = groups[index - 1];
      const after = groups[index];
      if (before === undefined || after === undefined) {
        continue;
      }
      const ordered =
        before.gaps.length > after.gaps.length ||
        (before.gaps.length === after.gaps.length && before.label <= after.label);
      expect(ordered).toBe(true);
    }
  });

  it('names each group after its part and labels gaps with no part as the whole product', () => {
    const groups = groupGaps(testBikeBundle);
    for (const group of groups) {
      if (group.nodeId === null) {
        expect(group.label).toBe(WHOLE_PRODUCT_LABEL);
      } else {
        const node = testBikeBundle.nodes.find((item) => item.id === group.nodeId);
        expect(group.label).toBe(node?.label);
      }
    }
  });
});
