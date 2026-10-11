import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';
import { testKettleBundle } from '../../test/fixtures/kettle';

import {
  chainHasContent,
  figureModeFor,
  hasLocatedSources,
  openQuestionsFor,
  unknownPlateFor,
} from './figure';

function wheelsetNode() {
  const node = testBikeBundle.nodes.find((candidate) => candidate.id === 'wheelset');
  if (node === undefined) {
    throw new Error('Test Bike wheelset node missing');
  }
  return node;
}

describe('figureModeFor', () => {
  it('shows the globe for a part with a located maker or site, and the plate without one', () => {
    expect(figureModeFor(testBikeBundle, { kind: 'part', nodeId: 'frame' })).toBe('globe');
    expect(figureModeFor(testBikeBundle, { kind: 'part', nodeId: 'wheelset' })).toBe('unknown');
  });

  it('shows the chain for a materials beat with a material or a process, and the plate without', () => {
    expect(figureModeFor(testBikeBundle, { kind: 'materials', nodeId: 'frame' })).toBe('chain');
    expect(figureModeFor(testKettleBundle, { kind: 'materials', nodeId: 'heating_element' })).toBe(
      'chain',
    );
  });

  it('shows the globe on the intro, the explode and the overview when the bundle has places', () => {
    for (const kind of ['intro', 'explode', 'overview']) {
      expect(figureModeFor(testBikeBundle, { kind, nodeId: null })).toBe('globe');
    }
  });

  it('shows the plate on those steps when the bundle has no place at all', () => {
    expect(
      figureModeFor({ ...testBikeBundle, places: [] }, { kind: 'overview', nodeId: null }),
    ).toBe('unknown');
  });

  it('is a function of the bundle: the same step gives the other figure once its places go', () => {
    const noPlaces = { ...testBikeBundle, places: [] };
    expect(figureModeFor(testBikeBundle, { kind: 'part', nodeId: 'frame' })).toBe('globe');
    expect(figureModeFor(noPlaces, { kind: 'part', nodeId: 'frame' })).toBe('unknown');
  });
});

describe('located sources and chains', () => {
  it('finds located places through makers and their sites, not through the part alone', () => {
    expect(hasLocatedSources(testKettleBundle, 'heating_element')).toBe(true);
    expect(hasLocatedSources(testKettleBundle, 'body')).toBe(false);
  });

  it('finds a chain by its materials or its processes', () => {
    expect(chainHasContent(testBikeBundle, 'frame')).toBe(true);
    expect(chainHasContent(testBikeBundle, 'wheelset')).toBe(false);
    expect(chainHasContent(testBikeBundle, 'not-in-bundle')).toBe(false);
  });
});

describe('unknownPlateFor', () => {
  it('states the maker and material boundary for a part with no chain', () => {
    const plate = unknownPlateFor(testBikeBundle, { kind: 'part', nodeId: 'wheelset' });
    expect(plate.kicker).toBe('Maker and material unconfirmed');
    expect(plate.statement).toBe('Maker and material are unconfirmed in the reviewed sources.');
  });

  it('names a maker while leaving the part factory unconfirmed', () => {
    const plate = unknownPlateFor(testKettleBundle, { kind: 'part', nodeId: 'body' });
    expect(plate.kicker).toBe('Factory unconfirmed');
    expect(plate.statement).toBe(
      'Test Body Moulders is named as a maker. Factory for this part is unconfirmed.',
    );
  });

  it('keeps a company-wide maker claim separate from the listing brand and the unit maker', () => {
    const baseClaim = testBikeBundle.claims.find((claim) => claim.id === 'c-company');
    if (baseClaim === undefined) throw new Error('Test company claim missing');
    const companyClaim = {
      ...baseClaim,
      id: 'c-frame-company-manufacturing',
      predicate: 'manufacturing_claim',
      statement: 'The company describes its manufacturing generally, not this frame.',
      scope: 'company_context' as const,
    };
    const bundle = {
      ...testBikeBundle,
      claims: [...testBikeBundle.claims, companyClaim],
      edges: [
        ...testBikeBundle.edges,
        {
          id: 'e-company-makes-frame',
          source: 'test_cycle',
          target: 'frame',
          relationship: 'makes',
          claim_ids: [companyClaim.id],
        },
      ],
    };
    const plate = unknownPlateFor(bundle, { kind: 'part', nodeId: 'frame' });
    expect(plate.statement).toContain('Company records name');
    expect(plate.statement).toContain('maker and factory for this part are unconfirmed');
    expect(plate.statement).not.toContain('named as a maker');
  });

  it('says only who is missing when the part has a chain to show', () => {
    const plate = unknownPlateFor(testBikeBundle, { kind: 'part', nodeId: 'frame' });
    expect(plate.kicker).toBe('Factory unconfirmed');
    expect(plate.statement).toBe('Maker is unconfirmed in the reviewed sources.');
  });

  it('states what is missing for a material beat', () => {
    const plate = unknownPlateFor(testKettleBundle, { kind: 'materials', nodeId: 'body' });
    expect(plate.statement).toBe('Material for this part is unconfirmed in the reviewed sources.');
  });

  it('lists the open questions filed under the part, in the bundle order', () => {
    const plate = unknownPlateFor(testBikeBundle, { kind: 'part', nodeId: 'wheelset' });
    expect(plate.questions).toEqual(
      testBikeBundle.gaps
        .filter((gap) => gap.node_ids.includes('wheelset') || gap.node_ids.includes('branta'))
        .map((gap) => gap.title),
    );
  });

  it('keeps shared current-part questions and excludes questions about another component', () => {
    const bundle = {
      ...testBikeBundle,
      nodes: [
        ...testBikeBundle.nodes,
        {
          ...wheelsetNode(),
          id: 'power_meter',
          label: 'Power meter',
        },
      ],
      gaps: [
        {
          id: 'factory-frame',
          title: 'Frame factory unconfirmed',
          description: '',
          node_ids: ['frame', 'frame_plant'],
        },
        {
          id: 'electronics',
          title: 'Power-meter electronics supplier unknown',
          description: '',
          node_ids: ['power_meter', 'frame_plant'],
        },
        {
          id: 'company-route',
          title: 'Company assembly route unconfirmed',
          description: '',
          node_ids: ['frame_plant'],
        },
      ],
    };
    const titles = openQuestionsFor(bundle, 'frame').map((gap) => gap.title);
    expect(titles).toEqual(['Frame factory unconfirmed', 'Company assembly route unconfirmed']);
  });

  it('never shows the plate on an intro, explode or overview step that has a located place', () => {
    for (const kind of ['intro', 'explode', 'overview']) {
      expect(figureModeFor(testBikeBundle, { kind, nodeId: null })).toBe('globe');
      expect(figureModeFor(testKettleBundle, { kind, nodeId: null })).toBe('globe');
    }
  });

  it('states what is missing for a study with no located place, and lists its open questions', () => {
    const bare = { ...testBikeBundle, places: [] };
    expect(figureModeFor(bare, { kind: 'overview', nodeId: null })).toBe('unknown');
    const plate = unknownPlateFor(bare, { kind: 'overview', nodeId: null });
    expect(plate.note).toBe('Factory locations for traced parts are unconfirmed.');
    expect(plate.statement).toMatch(
      /^(Makers are unconfirmed in the reviewed sources\.|.+ (is named as a maker|are named as makers)\. Factory locations for traced parts are unconfirmed\.)$/,
    );
    expect(plate.questions.length).toBe(testBikeBundle.gaps.length);
  });

  it('states that no traced-part maker is confirmed when none is named', () => {
    const bare = { ...testBikeBundle, places: [], edges: [] };
    const plate = unknownPlateFor(bare, { kind: 'intro', nodeId: null });
    expect(plate.kicker).toBe('Maker unconfirmed');
    expect(plate.statement).toBe('Makers are unconfirmed in the reviewed sources.');
  });
});
