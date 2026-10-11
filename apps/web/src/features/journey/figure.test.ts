import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';
import { testKettleBundle } from '../../test/fixtures/kettle';

import { chainHasContent, figureModeFor, hasLocatedSources, unknownPlateFor } from './figure';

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
  it('says nothing is recorded for a part with no maker, no place and no chain', () => {
    const plate = unknownPlateFor(testBikeBundle, { kind: 'part', nodeId: 'wheelset' });
    expect(plate.kicker).toBe('Nothing located, nothing recorded');
    expect(plate.statement).toBe('No source names who makes this part, or what it is made of.');
  });

  it('names a maker a source names but no place is located for', () => {
    const plate = unknownPlateFor(testKettleBundle, { kind: 'part', nodeId: 'body' });
    expect(plate.kicker).toBe('No place is located');
    expect(plate.statement).toBe(
      'Test Body Moulders is named as the maker. No source gives a place for it.',
    );
  });

  it('says only who is missing when the part has a chain to show', () => {
    const plate = unknownPlateFor(testBikeBundle, { kind: 'part', nodeId: 'frame' });
    expect(plate.kicker).toBe('No place is located');
    expect(plate.statement).toBe('No source names who makes this part.');
  });

  it('states what is missing for a material beat', () => {
    const plate = unknownPlateFor(testKettleBundle, { kind: 'materials', nodeId: 'body' });
    expect(plate.statement).toBe('No source says what this part is made of.');
  });

  it('lists the open questions filed under the part, in the bundle order', () => {
    const plate = unknownPlateFor(testBikeBundle, { kind: 'part', nodeId: 'wheelset' });
    expect(plate.questions).toEqual(
      testBikeBundle.gaps
        .filter((gap) => gap.node_ids.includes('wheelset') || gap.node_ids.includes('branta'))
        .map((gap) => gap.title),
    );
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
    expect(plate.note.startsWith('Nothing is drawn.')).toBe(true);
    expect(plate.statement).toMatch(
      /^(No source names who makes the traced parts\.|.+ (is named as a maker|are named as makers)\. No source gives a place for (it|them)\.)$/,
    );
    expect(plate.questions.length).toBe(testBikeBundle.gaps.length);
  });

  it('says no maker is named when no traced part names one', () => {
    const bare = { ...testBikeBundle, places: [], edges: [] };
    const plate = unknownPlateFor(bare, { kind: 'intro', nodeId: null });
    expect(plate.kicker).toBe('No maker is named');
    expect(plate.statement).toBe('No source names who makes the traced parts.');
  });
});
