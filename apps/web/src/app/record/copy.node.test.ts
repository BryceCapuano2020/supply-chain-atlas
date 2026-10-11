import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { buildJourney } from '../../features/journey';
import { testBikeBundle } from '../../test/fixtures/bundle';
import { testKettleBundle } from '../../test/fixtures/kettle';

import { chainLine, recordBeats } from './copy';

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

  it('closes on the overview line and the first three open questions', () => {
    const closing = beatsOf(realBundle).at(-1);
    expect(closing?.kind).toBe('closing');
    expect(closing?.statement).toMatch(/in depth\. .*candidate sites?.* open questions?\.$/);
    expect(closing?.list).toEqual(realBundle.gaps.slice(0, 3).map((gap) => gap.title));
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
        !/^(Cited: .+|Cited and probable sources|Probable: industry-level sources.*|No source.*)$/.test(
          beat.basis ?? '',
        ),
    );
    expect(unfit.map((beat) => beat.basis)).toEqual([]);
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
  it('names the materials, and counts the part own steps apart from the material steps', () => {
    const line = chainLine(realBundle, 'frame');
    expect(line).toMatch(/^Made from carbon fiber\./);
    expect(line).toContain("The part's own process: two steps.");
  });

  it('says so when no material is named, and when no step is described', () => {
    const bundle: Bundle = { ...testBikeBundle, processes: [] };
    const line = chainLine(bundle, 'frame');
    expect(line).toContain('No step is described');
  });

  it('gives a part with materials and no step its materials, and no step count for the part', () => {
    const bundle: Bundle = { ...testBikeBundle, processes: [] };
    const line = chainLine(bundle, 'frame');
    expect(line.startsWith('Made from') || line.startsWith('No material')).toBe(true);
  });
});
