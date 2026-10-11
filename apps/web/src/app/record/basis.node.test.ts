import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { buildJourney } from '../../features/journey';
import { testBikeBundle } from '../../test/fixtures/bundle';
import { testKettleBundle } from '../../test/fixtures/kettle';
import { must } from '../../test/helpers';

import {
  BASIS_MAX_CHARS,
  basisFromClaims,
  INDUSTRY_BASIS,
  NO_MAKER_BASIS,
  quietLine,
  recordSourceLabel,
  siteClaimsFor,
  sourceLabel,
  unknownBasis,
} from './basis';
import { recordBeats } from './copy';

import type { Bundle, Claim, Source } from '../../contract/types';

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

/** The source the `operates_site` claims of one maker cite most, computed from the JSON alone. */
function citedMostBySites(bundle: Bundle, makerId: string): Source | undefined {
  const siteIds = new Set(
    bundle.edges
      .filter((edge) => edge.relationship === 'operates_site' && edge.target === makerId)
      .map((edge) => edge.source),
  );
  const claimIds = new Set(
    bundle.edges
      .filter((edge) => edge.relationship === 'operates_site' && siteIds.has(edge.source))
      .flatMap((edge) => edge.claim_ids),
  );
  const counts = new Map<string, number>();
  for (const claim of bundle.claims) {
    if (!claimIds.has(claim.id)) {
      continue;
    }
    for (const id of new Set(claim.citations.map((citation) => citation.source_id))) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  const ordered = bundle.sources.filter((source) => counts.has(source.id));
  return ordered.reduce<Source | undefined>(
    (best, source) =>
      best === undefined || (counts.get(source.id) ?? 0) > (counts.get(best.id) ?? 0)
        ? source
        : best,
    undefined,
  );
}

describe('the basis of the sites beat, on the real bundle', () => {
  it('names the source that the operates_site claims of the part with the most sites cite', () => {
    const hero = realBundle.hero_node_ids
      .map((id) => ({ id, sites: siteClaimsIn(realBundle, id) }))
      .sort((a, b) => b.sites.length - a.sites.length)[0];
    expect(hero?.id).toBe('rear_derailleur');
    if (hero === undefined) throw new Error('the study traces a part with candidate sites');
    const maker = 'shimano';
    const expected = citedMostBySites(realBundle, maker);
    expect(expected?.id).toBe('grp-shimano-yuho22');
    if (expected === undefined) {
      throw new Error('the maker of the most sites has a source that its claims cite');
    }
    const supportingClaims = siteClaimsFor(realBundle, hero.id);
    expect(
      supportingClaims.some((claim) =>
        claim.citations.some((citation) => citation.source_id === expected.id),
      ),
    ).toBe(true);
    const beat = beatsOf(realBundle).find(
      (item) => item.partNodeId === hero.id && item.kind === 'who',
    );
    const retrieved = ` · retrieved ${expected.retrieved_at.slice(0, 4)}`;
    const room = BASIS_MAX_CHARS - 'Cited: '.length - retrieved.length;
    expect(beat?.basis).toBe(`Cited: ${recordSourceLabel(expected, room)}${retrieved}`);
    expect(beat?.basis).toBe('Cited: Shimano FY2022 report · retrieved 2026');
    expect(beat?.basis).not.toMatch(/\+\d+ more/);
    expect(beat?.basis?.length).toBeLessThanOrEqual(BASIS_MAX_CHARS);
  });

  it('does not name the listing that the sentence does not rest on', () => {
    const beat = beatsOf(realBundle).find(
      (item) => item.partNodeId === 'rear_derailleur' && item.kind === 'who',
    );
    expect(beat?.basis).not.toContain('RS7 listing');
  });

  it('gives the seven-plants statement the maker securities report', () => {
    const claims = siteClaimsFor(realBundle, 'rear_derailleur');
    expect(claims.length).toBeGreaterThan(0);
    expect(claims.every((claim) => claim.tier === 'cited')).toBe(true);
  });
});

function siteClaimsIn(bundle: Bundle, nodeId: string): Claim[] {
  return siteClaimsFor(bundle, nodeId);
}

describe('basisFromClaims', () => {
  const bundle: Bundle = {
    ...testBikeBundle,
    sources: [
      {
        id: 'a',
        title: 'Alpha report',
        publisher: 'Alpha Co',
        url: null,
        kind: 'manufacturer',
        retrieved_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'b',
        title: 'Beta note',
        publisher: 'Beta Press (mirror)',
        url: null,
        kind: 'reportage',
        retrieved_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'c',
        title: 'Gamma',
        publisher: 'Gamma Ltd',
        url: null,
        kind: 'reportage',
        retrieved_at: '2026-01-01T00:00:00Z',
      },
    ],
  };
  const cited = (id: string, sources: string[]): Claim =>
    ({
      id,
      tier: 'cited',
      citations: sources.map((source_id) => ({
        source_id,
        snapshot_id: 's',
        locator: 'l',
        quote: 'quote',
      })),
    }) as unknown as Claim;
  const probable = (id: string): Claim =>
    ({
      id,
      tier: 'probable',
      citations: [{ source_id: 'c', snapshot_id: 's', locator: 'l', quote: 'quote' }],
    }) as unknown as Claim;

  it('names the source cited by most of the claims, and counts the others', () => {
    const line = basisFromClaims(bundle, [
      cited('1', ['a']),
      cited('2', ['a', 'b']),
      cited('3', ['b']),
    ]);
    expect(line).toBe('Cited: Alpha Co: Alpha report, +1 more');
  });

  it('breaks a tie by the order of the bundle, so the same claims name the same source', () => {
    const line = basisFromClaims(bundle, [cited('1', ['b']), cited('2', ['a'])]);
    expect(line).toBe('Cited: Alpha Co: Alpha report, +1 more');
  });

  it('labels industry-level evidence as context when every claim is probable', () => {
    expect(basisFromClaims(bundle, [probable('1')])).toBe(INDUSTRY_BASIS);
  });

  it('labels both cited evidence and context when both support one sentence', () => {
    expect(basisFromClaims(bundle, [cited('1', ['a']), probable('2')])).toBe(
      'Cited and context sources',
    );
  });

  it('cuts a long source title at a word, so the whole basis line stays within 60 characters', () => {
    const long: Bundle = {
      ...bundle,
      sources: [
        {
          id: 'long',
          title: 'Mineral Commodity Summaries 2026: Bauxite and Alumina, with a very long subtitle',
          publisher: 'U.S. Geological Survey',
          url: null,
          kind: 'government_data',
          retrieved_at: '2026-01-01T00:00:00Z',
        },
      ],
    };
    const line = basisFromClaims(long, [cited('1', ['long']), cited('2', ['long'])]);
    expect(line.length).toBeLessThanOrEqual(BASIS_MAX_CHARS);
    expect(line.startsWith('Cited: U.S. Geological Survey: Mineral')).toBe(true);
    expect(line.endsWith('…')).toBe(true);
  });

  it('says there is no source for no claims', () => {
    expect(basisFromClaims(bundle, [])).toBe('No source');
  });

  it('shows a source title alone when the title already names its publisher', () => {
    const source: Source = {
      id: 'x',
      title: 'Alpha Co annual report',
      publisher: 'Alpha Co (text mirror)',
      url: null,
      kind: 'manufacturer',
      retrieved_at: '2026-01-01T00:00:00Z',
    };
    expect(sourceLabel(source)).toBe('Alpha Co annual report');
  });
});

describe('the basis of every beat, for both fixtures', () => {
  it.each([
    ['the test bike', testBikeBundle],
    ['the test kettle', testKettleBundle],
  ])(
    'gives %s a basis or a quiet line for every beat, in the forms the rules give',
    (_, bundle) => {
      const beats = beatsOf(bundle);
      const quiet = beats.filter((beat) => beat.kind === 'title' || beat.kind === 'closing');
      const stated = beats.filter((beat) => beat.kind !== 'title' && beat.kind !== 'closing');
      expect(quiet.map((beat) => beat.basis)).toEqual(quiet.map(() => null));
      expect(quiet.map((beat) => beat.note)).toEqual(quiet.map(() => quietLine(bundle)));
      expect(stated.map((beat) => beat.note)).toEqual(stated.map(() => null));
      const unfit = stated.filter(
        (beat) =>
          !/^(Cited: .+|Cited and context sources|Context: industry sources.*|No source.*)$/.test(
            beat.basis ?? '',
          ),
      );
      expect(unfit.map((beat) => beat.basis)).toEqual([]);
      const long = stated.filter((beat) => (beat.basis ?? '').length > BASIS_MAX_CHARS);
      expect(long.map((beat) => beat.basis)).toEqual([]);
    },
  );

  it('says that no source names a maker when the part has none', () => {
    const plain: Bundle = { ...testKettleBundle, edges: [] };
    expect(unknownBasis(plain, 'body')).toBe(NO_MAKER_BASIS);
  });

  it('gives the quiet line the counts and the research date of the study', () => {
    const citedSources = new Set(
      testBikeBundle.claims.flatMap((claim) =>
        claim.citations.map((citation) => citation.source_id),
      ),
    );
    expect(quietLine(testBikeBundle)).toBe(
      `${citedSources.size} sources · ${testBikeBundle.claims.length} statements · researched ${new Date(testBikeBundle.researched_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}`,
    );
  });

  it('does not count a stored source that no claim cites', () => {
    const unused: Source = {
      ...must(testBikeBundle.sources[0], 'a source'),
      id: 'unused',
      kind: 'government',
    };
    expect(quietLine({ ...testBikeBundle, sources: [...testBikeBundle.sources, unused] })).toBe(
      quietLine(testBikeBundle),
    );
  });
});

describe('the cut of a source label, at a natural boundary', () => {
  const source = (publisher: string, title: string): Source => ({
    id: 's',
    title,
    publisher,
    url: null,
    kind: 'reportage',
    retrieved_at: '2026-01-01T00:00:00Z',
  });

  it('drops a trailing parenthetical first, then cuts at a comma, before any cut at a word', () => {
    const report = source(
      'Shimano Inc. (filing text mirrored by edinetdb.jp)',
      'Shimano Inc. annual securities report, FY2022 (text mirror)',
    );
    expect(sourceLabel(report, 44, true)).toBe('Shimano Inc. annual securities report');
    expect(sourceLabel(report, 50)).toBe('Shimano Inc. annual securities report, FY2022');
    expect(sourceLabel(report, 60)).toBe(
      'Shimano Inc. annual securities report, FY2022 (text mirror)',
    );
  });

  it('gives a publisher its short form in capitals when the full name does not fit', () => {
    const tyres = source(
      'Japan Automobile Tyre Manufacturers Association (JATMA)',
      'Raw Materials (Tyre Industry of JAPAN)',
    );
    expect(sourceLabel(tyres, 44, true)).toBe('JATMA: Raw Materials');
  });

  it('names the publisher alone when no title clause fits beside a count', () => {
    const survey = source(
      'U.S. Geological Survey',
      'Mineral Commodity Summaries 2026: Bauxite and Alumina, with a very long subtitle',
    );
    expect(sourceLabel(survey, 44, true)).toBe('U.S. Geological Survey');
  });

  it('never ends a label with an ellipsis when the line counts further sources, for any source of the study', () => {
    const offenders = realBundle.sources
      .map((item) => ({ title: item.title, label: sourceLabel(item, 44, true) }))
      .filter(({ label }) => label.endsWith('…') || label.length > 44);
    expect(offenders).toEqual([]);
  });

  it('says where a single-source line is cut, with an ellipsis, when it counts no others', () => {
    const long = source(
      'U.S. Geological Survey',
      'Mineral Commodity Summaries 2026: Bauxite and Alumina',
    );
    expect(sourceLabel(long, 40)).toMatch(/…$/);
    expect(sourceLabel(long, 40).length).toBeLessThanOrEqual(40);
  });
});
