import { describe, expect, it } from 'vitest';

import { knowledgeSegments, knowledgeSentence } from './knowledge';

describe('knowledgeSegments', () => {
  it('gives each count its share of the whole bar', () => {
    const [cited, probable, open] = knowledgeSegments({ cited: 18, probable: 8, open: 9 });
    expect(cited?.share).toBeCloseTo(18 / 35, 6);
    expect(probable?.share).toBeCloseTo(8 / 35, 6);
    expect(open?.share).toBeCloseTo(9 / 35, 6);
    const total = (cited?.share ?? 0) + (probable?.share ?? 0) + (open?.share ?? 0);
    expect(total).toBeCloseTo(1, 6);
  });

  it('writes the counts in words with the right plural', () => {
    expect(knowledgeSegments({ cited: 1, probable: 0, open: 2 }).map((s) => s.label)).toEqual([
      '1 cited statement',
      '0 probable statements',
      '2 open questions',
    ]);
  });

  it('gives every segment a zero share when there is nothing to show', () => {
    expect(knowledgeSegments({ cited: 0, probable: 0, open: 0 }).map((s) => s.share)).toEqual([
      0, 0, 0,
    ]);
  });
});

describe('knowledgeSentence', () => {
  it('reads the three counts as one sentence', () => {
    expect(knowledgeSentence({ cited: 21, probable: 6, open: 8 })).toBe(
      '21 cited statements · 6 probable statements · 8 open questions',
    );
  });
});
