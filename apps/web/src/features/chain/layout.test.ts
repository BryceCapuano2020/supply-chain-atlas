import { describe, expect, it } from 'vitest';

import {
  CHAIN_METRICS,
  clipText,
  layoutChain,
  moreLabel,
  rowHeights,
  rowLabelLines,
  spreadCentres,
  wrapText,
} from './layout';
import { expectChainInvariants, segmentsOf } from './layoutChecks';
import { shortStepTitle, type ChainNode, type ChainStep } from './model';

function material(
  id: string,
  children: ChainNode[] = [],
  extra: Partial<ChainNode> = {},
): ChainNode {
  return {
    id,
    label: id.replace(/_/g, ' '),
    tier: 'cited',
    claimIds: [`${id}-claim`],
    worldNote: false,
    steps: [],
    stepsBy: null,
    children,
    more: 0,
    ...extra,
  };
}

function step(order: number, title: string, tier: 'cited' | 'probable' = 'cited'): ChainStep {
  return {
    id: `s${order}-${title.replace(/\W/g, '')}`,
    order,
    title,
    short: shortStepTitle(title),
    tier,
    claimIds: [`step-${order}`],
  };
}

function part(children: ChainNode[], extra: Partial<ChainNode> = {}): ChainNode {
  return { ...material('part', children), label: 'Part', ...extra };
}

/** A part with `width` materials under it, each with one input, and that input with one more: five levels. */
function stressTree(width: number): ChainNode {
  const leaf = (name: string): ChainNode => material(`${name}-deep`, []);
  const level3 = (name: string) => material(`${name}-l3`, [leaf(name)]);
  const level2 = (name: string) => material(`${name}-l2`, [level3(name)]);
  const level1 = (name: string) => material(`${name}-l1`, [level2(name)]);
  return part(Array.from({ length: width }, (_, index) => level1(`m${index}`)));
}

const WIDE = { width: 574, height: 392 };
const NARROW = { width: 358, height: 2000 };

describe('shortStepTitle', () => {
  it('keeps the words before a parenthesis or a comma', () => {
    expect(shortStepTitle('Stabilize (oxidize) the precursor')).toBe('Stabilize');
    expect(shortStepTitle('Harden, polish and coat')).toBe('Harden');
  });

  it('cuts a longer title at a word boundary, with an ellipsis, within 22 characters', () => {
    const cut = shortStepTitle('Carbonize at a generic temperature');
    expect(cut).toBe('Carbonize at a…');
    expect(cut.length).toBeLessThanOrEqual(22);
  });

  it('keeps a short title whole', () => {
    expect(shortStepTitle('Curing')).toBe('Curing');
  });
});

describe('text helpers', () => {
  it('wraps at word boundaries and splits a word longer than a line', () => {
    expect(wrapText('one two three', 7)).toEqual(['one two', 'three']);
    expect(wrapText('abcdefghij', 4)).toEqual(['abcd', 'efgh', 'ij']);
    expect(wrapText('   ', 10)).toEqual(['']);
  });

  it('clips at a word with an ellipsis, and keeps a short text whole', () => {
    expect(clipText('Surface treat and size', 12)).toBe('Surface…');
    expect(clipText('Curing', 12)).toBe('Curing');
  });

  it('labels the rows in words, and the deeper rows share the last label', () => {
    expect(rowLabelLines(0)).toEqual(['THE PART']);
    expect(rowLabelLines(1)).toEqual(['MADE FROM']);
    expect(rowLabelLines(2)).toEqual(['WHICH IS', 'MADE FROM']);
    expect(rowLabelLines(4)).toEqual(['AND', 'BEFORE', 'THAT']);
    expect(moreLabel(1)).toBe('+1 more material');
    expect(moreLabel(3)).toBe('+3 more materials');
  });
});

describe('spreadCentres', () => {
  it('centres a single box on its ideal, within the bounds', () => {
    expect(spreadCentres([300], 100, 50, 550)).toEqual([300]);
    expect(spreadCentres([10], 100, 50, 550)).toEqual([50]);
  });

  it('keeps the order and the spacing of siblings that share one parent', () => {
    const [a, b, c] = spreadCentres([200, 200, 200], 100, 50, 550);
    expect((b ?? 0) - (a ?? 0)).toBeCloseTo(112, 5);
    expect((c ?? 0) - (b ?? 0)).toBeCloseTo(112, 5);
  });

  it('pulls a run back inside the right bound without breaking the spacing', () => {
    const centres = spreadCentres([540, 540, 540], 100, 50, 550);
    expect(centres[2]).toBeLessThanOrEqual(550);
    expect((centres[1] ?? 0) - (centres[0] ?? 0)).toBeCloseTo(112, 5);
  });
});

describe('rowHeights', () => {
  it('gives every row at least what it needs and the plate the rest, in one sum', () => {
    const heights = rowHeights([96, 96, 96, 66], 378);
    expect(heights.reduce((sum, height) => sum + height, 0)).toBeCloseTo(378, 5);
    heights.forEach((height, index) => {
      expect(height).toBeGreaterThanOrEqual([96, 96, 96, 66][index] ?? 0);
    });
  });

  it('shares an even plate evenly when no row needs more than its share', () => {
    const heights = rowHeights([60, 60, 60, 60], 400);
    expect(heights).toEqual([100, 100, 100, 100]);
  });

  it('keeps a row at the minimum when the plate is short, and lets the plate scroll', () => {
    const heights = rowHeights([50, 50, 50, 50], 120);
    expect(heights.every((height) => height >= CHAIN_METRICS.minRow)).toBe(true);
    expect(heights.reduce((sum, height) => sum + height, 0)).toBeGreaterThan(120);
  });
});

describe('layoutChain: rows, boxes and elbows', () => {
  const tree = part([material('carbon', [material('pan')]), material('steel')]);

  it('stands the part, its materials and their inputs in rows, top to bottom', () => {
    const layout = layoutChain({ root: tree }, WIDE);
    expect(layout.narrow).toBe(false);
    expect(layout.labels.map((label) => label.lines.join(' '))).toEqual([
      'THE PART',
      'MADE FROM',
      'WHICH IS MADE FROM',
    ]);
    expect(layout.boxes.map((box) => box.depth)).toEqual([0, 1, 1, 2]);
    expectChainInvariants(layout);
  });

  it('fills the plate height with its rows', () => {
    const layout = layoutChain({ root: tree }, WIDE);
    const last = layout.boxes.reduce((bottom, box) => Math.max(bottom, box.y + box.height), 0);
    expect(last).toBeLessThanOrEqual(WIDE.height);
    expect(layout.height).toBe(WIDE.height);
  });

  it('puts a single child straight under its parent', () => {
    const layout = layoutChain({ root: tree }, WIDE);
    const carbon = layout.boxes.find((box) => box.id.endsWith('carbon'));
    const pan = layout.boxes.find((box) => box.id.endsWith('pan'));
    expect((pan?.x ?? 0) + (pan?.width ?? 0) / 2).toBeCloseTo(
      (carbon?.x ?? 0) + (carbon?.width ?? 0) / 2,
      1,
    );
  });

  it('draws one trunk per parent and one drop per child, each child tier styled', () => {
    const layout = layoutChain({ root: tree }, WIDE);
    expect(layout.trunks).toHaveLength(2);
    expect(layout.drops).toHaveLength(3);
    const drops = layout.drops.map((drop) => drop.tier);
    expect(drops.every((tier) => tier === 'cited')).toBe(true);
  });

  it('gives each box the width the row allows, at most 190 px', () => {
    const layout = layoutChain({ root: tree }, WIDE);
    for (const box of layout.boxes) {
      expect(box.width).toBeLessThanOrEqual(CHAIN_METRICS.maxWidth);
    }
    const row1 = layout.boxes.filter((box) => box.depth === 1);
    expect(new Set(row1.map((box) => box.width)).size).toBe(1);
  });

  it('keeps every box clear of the row labels in the gutter', () => {
    const layout = layoutChain({ root: tree }, WIDE);
    for (const label of layout.labels) {
      expect(label.x).toBe(0);
    }
    for (const box of layout.boxes) {
      expect(box.x).toBeGreaterThanOrEqual(CHAIN_METRICS.gutter);
    }
  });

  it('is deterministic for the same model and box', () => {
    expect(layoutChain({ root: tree }, WIDE)).toEqual(layoutChain({ root: tree }, WIDE));
  });
});

describe('layoutChain: steps on rails', () => {
  it('keeps the steps out of the boxes, on a rail of chips under the box', () => {
    const tree = part([
      material('carbon', [], {
        steps: [step(1, 'Stabilize (oxidize)'), step(2, 'Carbonize at a generic temperature')],
      }),
    ]);
    const layout = layoutChain({ root: tree }, WIDE);
    const box = layout.boxes.find((item) => item.id.endsWith('carbon'));
    const chips = layout.chips.filter((chip) => chip.boxId === box?.id);
    expect(chips.map((chip) => chip.label)).toEqual(['1 Stabilize', '2 Carbonize at a…']);
    expect(box?.nameLines.join(' ')).toBe('carbon');
    for (const chip of chips) {
      expect(chip.y).toBeGreaterThanOrEqual((box?.y ?? 0) + (box?.height ?? 0));
    }
    expect(layout.arrows.length).toBeGreaterThan(0);
    expectChainInvariants(layout);
  });

  it('gives a part whose box has children a rail to the right of its trunk', () => {
    const tree = part([material('carbon')], { steps: [step(1, 'Spin'), step(2, 'Wind')] });
    const layout = layoutChain({ root: tree }, WIDE);
    const root = layout.boxes.find((box) => box.depth === 0);
    const trunk = layout.trunks[0];
    const cx = (root?.x ?? 0) + (root?.width ?? 0) / 2;
    for (const chip of layout.chips) {
      expect(chip.x).toBeGreaterThan(cx);
    }
    expect(trunk?.d.startsWith(`M${Math.round(cx * 10) / 10} `)).toBe(true);
    expectChainInvariants(layout);
  });

  it('names the publisher on the rail when it fits, and hides it otherwise', () => {
    const short = part([], { steps: [step(1, 'Spin')], stepsBy: 'Toray' });
    const shortLayout = layoutChain({ root: short }, WIDE);
    expect(shortLayout.notes.map((note) => note.text)).toEqual(['as described by Toray']);
    expect(shortLayout.boxes[0]?.noteHidden).toBe(false);

    const long = part([], {
      steps: [step(1, 'Spin'), step(2, 'Wind'), step(3, 'Harden')],
      stepsBy: 'Toray Composite Materials America (CMA)',
    });
    const longLayout = layoutChain({ root: long }, { width: 260, height: 378 });
    expect(longLayout.notes).toEqual([]);
    expect(longLayout.boxes[0]?.noteHidden).toBe(true);
    expect(longLayout.boxes[0]?.railNote).toBe(
      'as described by Toray Composite Materials America (CMA)',
    );
    expectChainInvariants(longLayout);
  });

  it('wraps a rail to a second line rather than past its box', () => {
    const many = part([], {
      steps: [
        step(1, 'Mixing the compound'),
        step(2, 'Casing cords coated'),
        step(3, 'Assembling the tire'),
        step(4, 'Curing'),
      ],
    });
    const narrow = layoutChain({ root: many }, { width: 300, height: 378 });
    const lines = new Set(narrow.chips.map((chip) => chip.y));
    expect(lines.size).toBeGreaterThan(1);
    expectChainInvariants(narrow);
  });
});

describe('layoutChain: the collapsed box and the depth limit', () => {
  it('keeps the first four boxes of a row and collapses the rest into one "+N more" box at its end', () => {
    const tree = part([
      material('a'),
      material('b'),
      material('c'),
      material('d'),
      material('e'),
      material('f'),
    ]);
    const layout = layoutChain({ root: tree }, WIDE);
    const row = layout.boxes.filter((box) => box.depth === 1);
    expect(row).toHaveLength(5);
    expect(row[4]?.kind).toBe('more');
    expect(row[4]?.label).toBe('+2 more materials');
    expect(layout.hidden).toBe(2);
    expectChainInvariants(layout);
  });

  it('never replaces a whole row with a collapsed box', () => {
    const layout = layoutChain({ root: stressTree(6) }, WIDE);
    for (const depth of [1, 2, 3, 4]) {
      expect(
        layout.boxes.filter((box) => box.depth === depth && box.kind === 'material').length,
      ).toBeGreaterThan(0);
    }
  });

  it('draws at most five rows, and says on the fifth how much lies below it', () => {
    const six = part([
      material('a', [
        material('a2', [material('a3', [material('a4', [material('a5', [material('a6')])])])]),
      ]),
    ]);
    const layout = layoutChain({ root: six }, { width: 574, height: 600 });
    expect(new Set(layout.boxes.map((box) => box.depth))).toEqual(new Set([0, 1, 2, 3, 4]));
    const fifth = layout.boxes.find((box) => box.depth === 4);
    expect(fifth?.notes).toEqual(['+2 below, not drawn']);
    expect(layout.hidden).toBe(2);
    expectChainInvariants(layout);
  });

  it('stress: a five-level chain six wide keeps no more than five boxes in a row, and no overlap', () => {
    const layout = layoutChain({ root: stressTree(6) }, WIDE);
    const rows = new Map<number, number>();
    for (const box of layout.boxes) {
      rows.set(box.depth, (rows.get(box.depth) ?? 0) + 1);
    }
    for (const count of rows.values()) {
      expect(count).toBeLessThanOrEqual(CHAIN_METRICS.maxNodes + 1);
    }
    expect(layout.boxes.find((box) => box.depth === 1 && box.kind === 'more')?.label).toBe(
      '+2 more materials',
    );
    expect(layout.hidden).toBe(8);
    expectChainInvariants(layout);
  });

  it('stress: a narrow plate wraps the six-wide row two across and stays inside its width', () => {
    const layout = layoutChain({ root: stressTree(6) }, NARROW);
    expect(layout.narrow).toBe(true);
    const firstRow = layout.boxes.filter((box) => box.depth === 1);
    expect(new Set(firstRow.map((box) => box.y)).size).toBeGreaterThan(1);
    for (const box of layout.boxes) {
      expect(box.x + box.width).toBeLessThanOrEqual(NARROW.width);
    }
    expectChainInvariants(layout);
  });
});

describe('layoutChain: connectors', () => {
  it('draws only orthogonal segments in trunks and drops', () => {
    const layout = layoutChain({ root: stressTree(4) }, WIDE);
    for (const trunk of layout.trunks) {
      for (const segment of segmentsOf(trunk.d)) {
        expect(segment.axis).not.toBe('d');
      }
    }
    for (const drop of layout.drops) {
      for (const segment of segmentsOf(drop.d)) {
        expect(segment.axis).toBe('v');
      }
    }
  });

  it('starts a trunk on the parent bottom edge and ends a drop on the child top edge', () => {
    const layout = layoutChain({ root: stressTree(4) }, WIDE);
    expect(layout.trunks.length).toBeGreaterThan(0);
    expectChainInvariants(layout);
  });
});
