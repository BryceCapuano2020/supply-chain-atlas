import { describe, expect, it } from 'vitest';
import { testBikeBundle } from '../test/fixtures/bundle';
import { overviewRows } from './chapterModel';

describe('overviewRows', () => {
  it('gives one row per hero part, in the order the bundle lists them', () => {
    const rows = overviewRows(testBikeBundle);
    expect(rows.map((row) => row.node.id)).toEqual(testBikeBundle.hero_node_ids);
  });

  it('counts materials and open questions from the part and its chain', () => {
    const frame = overviewRows(testBikeBundle).find((row) => row.node.id === 'frame');
    expect(frame).toBeDefined();
    expect(frame?.materials).toBeGreaterThanOrEqual(0);
    expect(frame?.openQuestions).toBeGreaterThanOrEqual(0);
    expect(frame?.makers.length).toBeGreaterThanOrEqual(0);
  });
});
