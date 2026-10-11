import { describe, expect, it } from 'vitest';

import { parseBundle } from '../../contract/schema';
import { testBikeBundle } from '../../test/fixtures/bundle';
import { testKettleBundle } from '../../test/fixtures/kettle';

import { buildJourney } from './buildJourney';

import type { Bundle } from '../../contract/types';

const bike = buildJourney(testBikeBundle);
const kettle = buildJourney(testKettleBundle);

describe('buildJourney on the test bike', () => {
  it('orders intro, exploded view, two beats per traced part, then the overview', () => {
    expect(bike.map((step) => step.id)).toEqual([
      'intro',
      'explode',
      'part-frame',
      'materials-frame',
      'part-wheelset',
      'overview',
    ]);
  });

  it('uses a relevant lead finding when a bundle has no summary, rather than a count standfirst', () => {
    const bundle = { ...testBikeBundle, summary: undefined };
    const intro = buildJourney(bundle)[0];
    const lead = bundle.claims.find((claim) => claim.id === 'c-frame-spec');
    expect(intro?.lines[0]?.text).toBe(lead?.statement);
    expect(intro?.lines[0]?.text).not.toMatch(/\bparts?\b.*\btraced in depth\b/i);
  });

  it('orders traced parts by candidate sites, keeping the editor order for ties', () => {
    const reordered = buildJourney({
      ...testBikeBundle,
      hero_node_ids: ['wheelset', 'frame'],
      nodes: [
        ...testBikeBundle.nodes,
        {
          id: 'test_maker',
          label: 'Test Maker',
          kind: 'actor',
          category: 'manufacturer',
          chain_tier: 1,
          claim_ids: [],
        },
        {
          id: 'test_site',
          label: 'Test Site',
          kind: 'facility',
          category: 'manufacturing',
          chain_tier: 2,
          claim_ids: [],
        },
      ],
      edges: [
        ...testBikeBundle.edges,
        {
          id: 'maker-frame',
          source: 'test_maker',
          target: 'frame',
          relationship: 'makes',
          claim_ids: [],
        },
        {
          id: 'maker-site',
          source: 'test_maker',
          target: 'test_site',
          relationship: 'operates_site',
          claim_ids: [],
        },
      ],
    });
    expect(reordered.slice(2, 5).map((step) => step.nodeId)).toEqual([
      'frame',
      'frame',
      'wheelset',
    ]);
    const tied = buildJourney({ ...testBikeBundle, hero_node_ids: ['wheelset', 'frame'] });
    expect(tied.slice(2, 5).map((step) => step.nodeId)).toEqual(['wheelset', 'frame', 'frame']);
  });

  it('names each beat in words, with its position', () => {
    expect(bike[2]?.eyebrow).toBe('Part 1 of 2 · Who makes it');
    expect(bike[3]?.eyebrow).toBe('Part 1 of 2 · What it is made of');
  });

  it('shows the figure each step calls for: the globe, the chain, or the plate', () => {
    expect(bike.map((step) => step.figure)).toEqual([
      'globe',
      'globe',
      'globe',
      'chain',
      'unknown',
      'globe',
    ]);
  });

  it('takes the explode and overview titles from the bundle journey block', () => {
    expect(bike[1]?.title).toBe('Two parts, one test plant');
    expect(bike[5]?.title).toBe('The test sources');
  });

  it('writes the overview lead from the counts, in plain words', () => {
    expect(bike[5]?.lines[0]?.text).toBe(
      'Two parts in depth. No candidate site is on record for this fictional test object. One open question.',
    );
  });

  it('leads the who beat with the lead statement of the part, cited', () => {
    expect(bike[2]?.lines[0]).toMatchObject({ tier: 'cited' });
    expect(bike[2]?.lines[0]?.text).toContain('6061');
  });

  it('is deterministic', () => {
    expect(buildJourney(testBikeBundle)).toEqual(buildJourney(testBikeBundle));
  });
});

describe('buildJourney on the test kettle, a different kind of item', () => {
  it('builds two beats for each hero and gives the unplaced body a plate for its who beat', () => {
    expect(kettle.map((step) => step.id)).toEqual([
      'intro',
      'explode',
      'part-heating_element',
      'materials-heating_element',
      'part-body',
      'materials-body',
      'overview',
    ]);
    expect(kettle.find((step) => step.id === 'part-body')?.figure).toBe('unknown');
    expect(kettle.find((step) => step.id === 'part-heating_element')?.figure).toBe('globe');
  });

  it('leads the who beat with the first lead statement, and shows its candidate-site sentence second', () => {
    const heating = kettle.find((step) => step.id === 'part-heating_element');
    expect(heating?.lines).toHaveLength(2);
    const leads = testKettleBundle.claims.filter((claim) =>
      ['element-listed', 'element-maker-claim'].includes(claim.id),
    );
    expect(heating?.lines[0]?.text).toBe(leads[0]?.statement.replace(/\s+/g, ' ').trim());
    expect(heating?.lines[1]).toMatchObject({ site: true, tier: null });
    expect(heating?.lines[1]?.text).toBe(
      'One Test Element Works site is on record. No source says whether it made this heating element.',
    );
  });

  it('opens the "what it is made of" beat with the plain summary of its materials and steps', () => {
    const materials = kettle.find((step) => step.id === 'materials-heating_element');
    expect(materials?.lines[0]?.text).toContain('Industry sources describe nichrome.');
    expect(materials?.lines[0]?.text).toContain(
      'The published build records one manufacturing process',
    );
    expect(materials?.lines[0]?.text).not.toContain("part's own process");
    expect(materials?.lines[0]?.tier).toBeNull();
  });

  it('takes the explode title from the bundle, not from the parts', () => {
    expect(kettle[1]?.title).toBe('Five parts, two traced in depth');
  });
});

describe('buildJourney for a part with neither beat', () => {
  const bare: Bundle = parseBundle({
    ...testBikeBundle,
    places: [],
    processes: [],
    edges: testBikeBundle.edges.filter((edge) => edge.relationship !== 'material_for'),
  });
  const steps = buildJourney(bare);

  it('gives the part one plate beat instead of two', () => {
    const frame = steps.filter((step) => step.nodeId === 'frame');
    expect(frame).toHaveLength(1);
    expect(frame[0]).toMatchObject({ kind: 'part', figure: 'unknown' });
    expect(frame[0]?.eyebrow).toBe('Part 1 of 2 · Maker and material unconfirmed');
  });

  it('draws no globe when the bundle places nothing, and still builds the rest', () => {
    expect(steps.map((step) => step.figure)).toEqual([
      'unknown',
      'unknown',
      'unknown',
      'unknown',
      'unknown',
    ]);
  });
});

describe('buildJourney reference integrity', () => {
  for (const [name, bundle] of [
    ['bike', testBikeBundle],
    ['kettle', testKettleBundle],
  ] as const) {
    it(`every id in every step exists in the bundle (${name})`, () => {
      const nodes = new Set(bundle.nodes.map((node) => node.id));
      const places = new Set(bundle.places.map((place) => place.id));
      const claims = new Set(bundle.claims.map((claim) => claim.id));
      for (const step of buildJourney(bundle)) {
        step.nodeIds.forEach((id) => {
          expect(nodes.has(id)).toBe(true);
        });
        step.placeIds.forEach((id) => {
          expect(places.has(id)).toBe(true);
        });
        step.claimIds.forEach((id) => {
          expect(claims.has(id)).toBe(true);
        });
        expect(step.lines.length).toBeGreaterThan(0);
      }
    });
  }
});
