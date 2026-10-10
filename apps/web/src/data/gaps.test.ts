import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';

import { gapsForNode, gapsTouching, groupGaps, WHOLE_PRODUCT_LABEL } from './gaps';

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
    const expected = groups.map((group) =>
      group.nodeId === null
        ? WHOLE_PRODUCT_LABEL
        : testBikeBundle.nodes.find((item) => item.id === group.nodeId)?.label,
    );
    expect(groups.map((group) => group.label)).toEqual(expected);
  });
});

describe('gapsForNode and gapsTouching', () => {
  it('returns the gaps that name a node, or any of a set of nodes', () => {
    const forFrame = gapsForNode(testBikeBundle, 'frame');
    expect(forFrame.every((gap) => gap.node_ids.includes('frame'))).toBe(true);
    const touching = gapsTouching(testBikeBundle, new Set(['frame']));
    expect(touching.map((gap) => gap.id)).toEqual(forFrame.map((gap) => gap.id));
    expect(gapsTouching(testBikeBundle, new Set())).toEqual([]);
  });
});
