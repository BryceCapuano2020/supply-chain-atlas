import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';

import { overviewRows } from './chapterModel';

describe('overviewRows', () => {
  it('gives one row per hero part, in the order the bundle lists them', () => {
    const rows = overviewRows(testBikeBundle);
    expect(rows.map((row) => row.node.id)).toEqual(testBikeBundle.hero_node_ids);
  });

  it('reports material coverage and open questions for each traced part', () => {
    const rows = overviewRows(testBikeBundle);
    expect(
      rows.map((row) => ({
        id: row.node.id,
        makers: row.makers,
        sites: row.sites,
        materials: row.materials,
        openQuestions: row.openQuestions,
      })),
    ).toEqual([
      { id: 'frame', makers: [], sites: 0, materials: 'Not recorded', openQuestions: 0 },
      { id: 'wheelset', makers: [], sites: 0, materials: 'Not recorded', openQuestions: 1 },
    ]);
  });
});
