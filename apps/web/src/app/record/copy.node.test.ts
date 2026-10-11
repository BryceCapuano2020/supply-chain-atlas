import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { buildJourney } from '../../features/journey';
import { testBikeBundle } from '../../test/fixtures/bundle';
import { testKettleBundle } from '../../test/fixtures/kettle';

import { chainLine, materialSummaryClaims, recordBeats } from './copy';

import type { Bundle } from '../../contract/types';

const realBundle = JSON.parse(
  readFileSync(
    resolve(
      dirname(fileURLToPath(import.meta.url)),
      '../../../../../data/products/xlab-rs7/bundle.json',
    ),
    'utf8',
  ),
) as Bundle;

function beatsOf(bundle: Bundle) {
  return recordBeats(bundle, buildJourney(bundle));
}

describe('recordBeats', () => {
  it('cuts the title, the explode, one who beat per traced part, one chain beat, then the closing card', () => {
    const beats = beatsOf(realBundle);
    expect(beats.map((beat) => beat.kind)).toEqual([
      'title',
      'explode',
      ...realBundle.hero_node_ids.map(() => 'who'),
      'chain',
      'closing',
    ]);
  });

  it('states the first sites beat with the maker and the site count, from the data', () => {
    const who = beatsOf(realBundle).find((beat) => beat.kind === 'who' && beat.figure === 'globe');
    expect(who).toBeDefined();
    expect(who?.statement).toMatch(/^(One|[A-Z][a-z]+|\d+) .+ sites? (is|are) on record\./);
    expect(who?.statement).not.toMatch(/operat/);
    expect(who?.statement).toContain('No source says');
    expect(who?.statement).toContain('this ');
  });

  it('gives a traced part with no sites the unknown statement, and no globe', () => {
    const plate = beatsOf(realBundle).find((beat) => beat.kind === 'who' && beat.figure === 'art');
    expect(plate).toBeDefined();
    expect(plate?.statement.length).toBeGreaterThan(0);
  });

  it('names the part and prints every candidate site in the beat caption', () => {
    const beat = beatsOf(realBundle).find((item) => item.id === 'who-rear_derailleur');
    expect(beat?.eyebrow).toMatch(/Rear derailleur/);
    expect(beat?.listLabel).toMatch(/Candidate sites on record/);
    expect(beat?.list).toHaveLength(1);
    expect(beat?.list[0]).toContain('Sakai');
    expect(beat?.list[0]).toContain('Shimonoseki');
    expect(beat?.list[0]).not.toMatch(/\+\d/);
    expect(beat?.basis).toMatch(/retrieved 2026/);
  });

  it('closes on the overview line and questions tied to the traced parts', () => {
    const closing = beatsOf(realBundle).at(-1);
    expect(closing?.kind).toBe('closing');
    expect(closing?.statement).toBe(
      'The evidence identifies components and some materials; the factories remain unconfirmed.',
    );
    expect(closing?.list).toEqual([
      'Which Shimano plant makes this derailleur?',
      'Which factory built this frame?',
      'Which wheelset does this bike have?',
    ]);
    expect(closing?.deck).toBe('Explore the evidence for each part.');
    expect(closing?.list.join(' ')).not.toMatch(/power-meter/i);
  });

  it('uses coverage-aware closing copy when factories are confirmed or no sites are recorded', () => {
    const confirmed = structuredClone(testKettleBundle);
    confirmed.hero_node_ids = ['heating_element'];
    confirmed.claims = confirmed.claims.map((claim) =>
      claim.id === 'element-plant-claim' ? { ...claim, scope: 'published_build' } : claim,
    );
    confirmed.edges.push({
      id: 'element-site-for-coverage-test',
      source: 'element_plant',
      target: 'heating_element',
      relationship: 'operates_site',
      claim_ids: ['element-plant-claim'],
    });
    const confirmedClosing = beatsOf(confirmed).at(-1);
    expect(confirmedClosing?.statement).toBe(
      'The evidence identifies factories for every traced part.',
    );
    expect(confirmedClosing?.deck).toBe('Explore the evidence for each part.');

    const noSites = structuredClone(testKettleBundle);
    noSites.edges = noSites.edges.filter((edge) => edge.relationship !== 'operates_site');
    const noSitesClosing = beatsOf(noSites).at(-1);
    expect(noSitesClosing?.statement).toMatch(/factories remain unconfirmed\.$/);
    expect(noSitesClosing?.statement).not.toMatch(/candidate sites|open questions/);
  });

  it('gives every statement a basis line, and the title and closing cards a quiet line instead', () => {
    const beats = beatsOf(realBundle);
    const quiet = beats.filter((beat) => beat.kind === 'title' || beat.kind === 'closing');
    const stated = beats.filter((beat) => beat.kind !== 'title' && beat.kind !== 'closing');
    expect(quiet.map((beat) => beat.basis)).toEqual(quiet.map(() => null));
    const unquiet = quiet.filter(
      (beat) => !/^\d+ sources · \d+ statements · researched .+$/.test(beat.note ?? ''),
    );
    expect(unquiet.map((beat) => beat.note)).toEqual([]);
    expect(stated.map((beat) => beat.note)).toEqual(stated.map(() => null));
    const unfit = stated.filter(
      (beat) =>
        !/^(Cited: .+|Cited and context sources|Context: industry sources.*|No source.*)( · retrieved \d{4}(?:\/\d{4})*)?$/.test(
          beat.basis ?? '',
        ),
    );
    expect(unfit.map((beat) => beat.basis)).toEqual([]);
  });

  it('uses concise dated source credits for every cited beat in the complete study recording', () => {
    const completeStory = beatsOf(realBundle);
    expect(completeStory).toHaveLength(8);
    expect(completeStory.every((beat) => !/\+\d+ more/.test(beat.basis ?? ''))).toBe(true);
    const beats = completeStory.filter((beat) => beat.kind !== 'title' && beat.kind !== 'closing');
    expect(beats).toHaveLength(6);
    const cited = beats.filter((beat) => beat.basis?.startsWith('Cited:'));
    expect(cited.length).toBeGreaterThan(0);
    for (const beat of cited) {
      const source = beat.basis?.match(/retrieved \d{4}(?:\/\d{4})*/);
      expect(source, `${beat.id} should include its source retrieval year`).not.toBeNull();
    }
    for (const id of ['who-frame', 'who-wheelset', 'who-tires']) {
      expect(cited.find((beat) => beat.id === id)?.basis, `${id} credit`).toMatch(
        /^Cited: .+ · retrieved \d{4}(?:\/\d{4})*$/,
      );
    }
  });

  it('works for the test bike and the test kettle, with the same beats', () => {
    for (const bundle of [testBikeBundle, testKettleBundle]) {
      const beats = beatsOf(bundle);
      expect(beats[0]?.kind).toBe('title');
      expect(beats.at(-1)?.kind).toBe('closing');
      expect(beats.every((beat) => beat.textLength > 0)).toBe(true);
    }
  });
});

describe('chainLine', () => {
  it('uses the journey materials summary, including the product scope and contextual production', () => {
    const line = chainLine(realBundle, 'frame');
    expect(line).toMatch(/^The published build specifies carbon fiber\./);
    expect(line).toContain(
      'The reviewed sources do not establish this part’s manufacturing process',
    );
    expect(line).toContain('Production of carbon fiber');
  });

  it('says so when no material is named, and when no step is described', () => {
    const bundle: Bundle = { ...testBikeBundle, processes: [] };
    const line = chainLine(bundle, 'frame');
    expect(line).toContain('do not establish this part’s manufacturing process');
  });

  it('gives a part with materials and no step its materials, and no step count for the part', () => {
    const bundle: Bundle = { ...testBikeBundle, processes: [] };
    const line = chainLine(bundle, 'frame');
    expect(
      line.startsWith('The published build specifies') ||
        line.startsWith('The reviewed sources do not specify'),
    ).toBe(true);
  });

  it('credits the process claims used by its summary and excludes unrelated part process scopes', () => {
    const claims = materialSummaryClaims(realBundle, 'frame');
    const ids = new Set(claims.map((claim) => claim.id));
    const carbonFiberProcesses = realBundle.processes
      .filter((process) => process.node_id === 'frm-carbon-fibre')
      .flatMap((process) => process.claim_ids);
    expect(carbonFiberProcesses.every((id) => ids.has(id))).toBe(true);
    expect(ids.has('frm-xds-process-merged')).toBe(false);
    expect(claims.every((claim) => claim.scope !== 'owner_unit')).toBe(true);
  });
});
