import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';

import { BundleParseError, parseBundle, parseIndex } from './schema';

import type { SchemaMatchesBundleType } from './schema';
import type { Bundle } from './types';

const minimal = {
  schema_version: '2.0',
  id: 'minimal',
  title: 'Minimal',
  subtitle: 'Only required keys',
  researched_at: '2026-01-01T00:00:00Z',
  product_scope: 'Minimal scope',
  hero_node_ids: [],
  illustration: { asset: 'illustration.svg', view_box: [100, 100], parts: [] },
  sources: [],
  snapshots: [],
  nodes: [],
  claims: [],
  edges: [],
  places: [],
  processes: [],
  routes: [],
  chapters: [],
  gaps: [],
};

function issuesFor(input: unknown): string[] {
  try {
    parseBundle(input);
  } catch (error) {
    if (error instanceof BundleParseError) {
      return error.issues.map((issue) => issue.path);
    }
    throw error;
  }
  throw new Error('expected parseBundle to throw');
}

function withPatch(patch: Record<string, unknown>): unknown {
  return { ...minimal, ...patch };
}

function withBundle(patch: Record<string, unknown>): unknown {
  return { ...testBikeBundle, ...patch };
}

function setPart(input: Bundle, patch: Partial<Bundle['illustration']['parts'][number]>): void {
  Object.assign(input.illustration.parts[0] ?? {}, patch);
}

describe('parseBundle', () => {
  it('accepts the minimal valid bundle', () => {
    expect(parseBundle(minimal).id).toBe('minimal');
  });

  it('accepts the shared test fixture unchanged', () => {
    expect(parseBundle(structuredClone(testBikeBundle))).toEqual(testBikeBundle);
  });

  it('rejects a missing required key and names its path', () => {
    const rest: Record<string, unknown> = { ...testBikeBundle };
    delete rest['researched_at'];
    expect(issuesFor(rest)).toContain('researched_at');
  });

  it('rejects an unknown key on an object, because the contract is exact', () => {
    const input = structuredClone(testBikeBundle);
    Object.assign(input.nodes[0] ?? {}, { notes: 'extra' });
    expect(issuesFor(input)).toContain('nodes.0');
  });

  it('rejects a wrong schema_version', () => {
    expect(issuesFor(withPatch({ schema_version: '1.0' }))).toEqual(['schema_version']);
  });

  it('rejects an enum value outside the contract', () => {
    const input = structuredClone(testBikeBundle);
    const claim = input.claims[0];
    if (!claim) throw new Error('fixture has no claims');
    Object.assign(claim, { tier: 'maybe' });
    expect(issuesFor(input)).toEqual(['claims.0.tier']);
  });

  it('rejects a node kind outside the five kinds', () => {
    const input = structuredClone(testBikeBundle);
    const node = input.nodes[1];
    if (!node) throw new Error('fixture has no nodes');
    Object.assign(node, { kind: 'supplier' });
    expect(issuesFor(input)).toEqual(['nodes.1.kind']);
  });

  it('rejects a chain_tier outside 0..3 and null', () => {
    const input = structuredClone(testBikeBundle);
    const node = input.nodes[1];
    if (!node) throw new Error('fixture has no nodes');
    Object.assign(node, { chain_tier: 4 });
    expect(issuesFor(input)).toEqual(['nodes.1.chain_tier']);
  });

  it('rejects a view_box that is not a two-number tuple', () => {
    expect(
      issuesFor(withPatch({ illustration: { asset: 'a.svg', view_box: [800], parts: [] } })),
    ).toEqual(['illustration.view_box']);
  });

  it('rejects a view_box with a non-positive number', () => {
    expect(
      issuesFor(withPatch({ illustration: { asset: 'a.svg', view_box: [800, 0], parts: [] } })),
    ).toEqual(['illustration.view_box.1']);
  });

  it('rejects a wrong type on a nested citation and reports the full path', () => {
    const input = structuredClone(testBikeBundle);
    const citation = input.claims[0]?.citations[0];
    if (!citation) throw new Error('fixture has no citation');
    Object.assign(citation, { snapshot_id: 42 });
    expect(issuesFor(input)).toEqual(['claims.0.citations.0.snapshot_id']);
  });

  it('accepts a null source url and a null snapshot original_url (owner statements)', () => {
    const input = structuredClone(testBikeBundle);
    const source = input.sources[0];
    const snapshot = input.snapshots[0];
    if (!source || !snapshot) throw new Error('fixture has no source or snapshot');
    Object.assign(source, { url: null });
    Object.assign(snapshot, { original_url: null });

    const parsed = parseBundle(input);
    expect(parsed.sources[0]?.url).toBeNull();
    expect(parsed.snapshots[0]?.original_url).toBeNull();
  });

  it('rejects a source url that is a string but not an exact http(s) URL', () => {
    const badUrls = [
      '',
      'not a url',
      'ftp://example.test/file',
      'javascript:alert(1)',
      'https://user:pw@example.test/x',
      'https://user@example.test/x',
      'https://@example.test/x',
      'https://example.test/a b',
      ' https://example.test/x',
      'https://example.test/x\u0007',
      'https:///nohost',
    ];
    for (const url of badUrls) {
      const input = structuredClone(testBikeBundle);
      Object.assign(input.sources[0] ?? {}, { url });
      expect({ case: url, issues: issuesFor(input) }).toEqual({
        case: url,
        issues: ['sources.0.url'],
      });
    }
  });

  it('accepts an http URL and a bare https host with a path, query and fragment', () => {
    const input = structuredClone(testBikeBundle);
    Object.assign(input.sources[0] ?? {}, { url: 'http://example.test/a?b=1#c' });
    expect(parseBundle(input).sources[0]?.url).toBe('http://example.test/a?b=1#c');
  });

  it('rejects a snapshot original_url that is not an http(s) URL', () => {
    const input = structuredClone(testBikeBundle);
    Object.assign(input.snapshots[0] ?? {}, { original_url: 'ftp://example.test/page' });
    expect(issuesFor(input)).toEqual(['snapshots.0.original_url']);
  });

  it('rejects a snapshot original_url with credentials', () => {
    const input = structuredClone(testBikeBundle);
    Object.assign(input.snapshots[0] ?? {}, { original_url: 'https://u:p@example.test/page' });
    expect(issuesFor(input)).toEqual(['snapshots.0.original_url']);
  });

  it('rejects an id that breaks the id pattern, on entities and on references', () => {
    const cases: [string, (input: Bundle) => void][] = [
      ['nodes.0.id', (input) => Object.assign(input.nodes[0] ?? {}, { id: '' })],
      ['nodes.0.id', (input) => Object.assign(input.nodes[0] ?? {}, { id: 'bad id' })],
      ['nodes.0.id', (input) => Object.assign(input.nodes[0] ?? {}, { id: '-leading' })],
      ['nodes.0.id', (input) => Object.assign(input.nodes[0] ?? {}, { id: 'x'.repeat(129) })],
      [
        'illustration.parts.0.group_id',
        (input) => {
          setPart(input, { group_id: 'a"]' });
        },
      ],
      [
        'claims.0.subject_id',
        (input) => Object.assign(input.claims[0] ?? {}, { subject_id: 'a/b' }),
      ],
      ['edges.0.source', (input) => Object.assign(input.edges[0] ?? {}, { source: 'a b' })],
      [
        'processes.0.place_id',
        (input) => Object.assign(input.processes[0] ?? {}, { place_id: 'a.b' }),
      ],
    ];
    for (const [path, mutate] of cases) {
      const input = structuredClone(testBikeBundle);
      mutate(input);
      expect(issuesFor(input)).toEqual([path]);
    }
  });

  it('accepts an id of exactly 128 characters', () => {
    const input = structuredClone(testBikeBundle);
    Object.assign(input.nodes[0] ?? {}, { id: 'x'.repeat(128) });
    expect(parseBundle(input).nodes[0]?.id).toBe('x'.repeat(128));
  });

  it('rejects text that is blank or has no letter or digit', () => {
    for (const statement of ['', '   ', '...', '—']) {
      const input = structuredClone(testBikeBundle);
      Object.assign(input.claims[0] ?? {}, { statement });
      expect({ case: statement, issues: issuesFor(input) }).toEqual({
        case: statement,
        issues: ['claims.0.statement'],
      });
    }
  });

  it('rejects a quote with fewer than four non-whitespace characters', () => {
    for (const quote of ['', '   ', 'ab', 'a  b']) {
      const input = structuredClone(testBikeBundle);
      const citation = input.claims[0]?.citations[0];
      if (!citation) throw new Error('fixture has no citation');
      Object.assign(citation, { quote });
      expect({ case: quote, issues: issuesFor(input) }).toEqual({
        case: quote,
        issues: ['claims.0.citations.0.quote'],
      });
    }
  });

  it('rejects a timestamp without an offset or Z, or that is not a real instant', () => {
    for (const researched_at of [
      '2026-01-15',
      '2026-01-15T00:00:00',
      'banana',
      '2026-02-30T00:00:00Z',
    ]) {
      expect({ case: researched_at, issues: issuesFor(withBundle({ researched_at })) }).toEqual({
        case: researched_at,
        issues: ['researched_at'],
      });
    }
  });

  it('accepts timestamps with Z or a numeric offset', () => {
    for (const researched_at of ['2026-01-15T00:00:00Z', '2026-01-15T09:30:00+01:00']) {
      expect(parseBundle(withBundle({ researched_at })).researched_at).toBe(researched_at);
    }
  });

  it('rejects an order that is not an integer of at least 1', () => {
    for (const order of [0, -4, 1.5, Number.NaN]) {
      const input = structuredClone(testBikeBundle);
      Object.assign(input.processes[0] ?? {}, { order });
      expect({ case: String(order), issues: issuesFor(input) }).toEqual({
        case: String(order),
        issues: ['processes.0.order'],
      });
    }
  });

  it('rejects latitude and longitude outside their ranges', () => {
    const lat = structuredClone(testBikeBundle);
    Object.assign(lat.places[0] ?? {}, { lat: 500 });
    expect(issuesFor(lat)).toEqual(['places.0.lat']);

    const lon = structuredClone(testBikeBundle);
    Object.assign(lon.places[0] ?? {}, { lon: -180.5 });
    expect(issuesFor(lon)).toEqual(['places.0.lon']);
  });

  it('accepts coordinates on the range edges', () => {
    const input = structuredClone(testBikeBundle);
    Object.assign(input.places[0] ?? {}, { lat: -90, lon: 180 });
    const place = parseBundle(input).places[0];
    expect({ lat: place?.lat, lon: place?.lon }).toEqual({ lat: -90, lon: 180 });
  });

  it('rejects a hotspot outside 0 to 100', () => {
    const input = structuredClone(testBikeBundle);
    Object.assign(input.nodes[1]?.hotspot ?? {}, { x: 500 });
    expect(issuesFor(input)).toEqual(['nodes.1.hotspot.x']);
  });

  it('rejects a country that is not two uppercase letters', () => {
    for (const country of ['usa', 'U', 'U1', 'us']) {
      const input = structuredClone(testBikeBundle);
      Object.assign(input.places[0] ?? {}, { country });
      expect({ case: country, issues: issuesFor(input) }).toEqual({
        case: country,
        issues: ['places.0.country'],
      });
    }
  });

  it('rejects an illustration asset that is not a bare file name', () => {
    for (const asset of ['../../index.json', 'a/b.svg', 'a\\b.svg', '.hidden.svg', '', ' a.svg']) {
      expect({
        case: asset,
        issues: issuesFor(withPatch({ illustration: { asset, view_box: [800, 600], parts: [] } })),
      }).toEqual({ case: asset, issues: ['illustration.asset'] });
    }
  });

  it('rejects a sha256 that is not 64 lowercase hex characters', () => {
    for (const sha256 of ['ABC', 'g'.repeat(64), 'A'.repeat(64), 'a'.repeat(63)]) {
      const input = structuredClone(testBikeBundle);
      Object.assign(input.snapshots[0] ?? {}, { sha256 });
      expect({ case: sha256, issues: issuesFor(input) }).toEqual({
        case: sha256,
        issues: ['snapshots.0.sha256'],
      });
    }
  });

  it('rejects an unknown key on a gap, such as claim_ids, because the contract is exact', () => {
    const input = structuredClone(testBikeBundle);
    Object.assign(input.gaps[0] ?? {}, { claim_ids: ['c-frame-spec'] });
    expect(issuesFor(input)).toEqual(['gaps.0']);
  });

  it('rejects a source url that is absent rather than null', () => {
    const input = structuredClone(testBikeBundle);
    const source: Record<string, unknown> = { ...input.sources[0] };
    delete source['url'];
    input.sources[0] = source as unknown as (typeof input.sources)[number];
    expect(issuesFor(input)).toEqual(['sources.0.url']);
  });

  it('accepts several illustration parts for the same node_id, with unique group ids', () => {
    const input = structuredClone(testBikeBundle);
    const parts = input.illustration.parts.filter((part) => part.node_id === 'wheelset');

    expect(parts.length).toBe(2);
    expect(new Set(parts.map((part) => part.group_id)).size).toBe(2);
    expect(parseBundle(input).illustration.parts).toEqual(input.illustration.parts);
  });

  it('rejects an illustration part without a node_id', () => {
    const input = structuredClone(testBikeBundle);
    const part: Record<string, unknown> = { ...input.illustration.parts[0] };
    delete part['node_id'];
    input.illustration.parts[0] = part as unknown as (typeof input.illustration.parts)[number];
    expect(issuesFor(input)).toEqual(['illustration.parts.0.node_id']);
  });

  it('rejects a non-object root with an explicit root message', () => {
    expect(() => parseBundle(null)).toThrow(/\(root\)/);
  });

  it('lists every failing path in the error message', () => {
    const input = structuredClone(testBikeBundle);
    Object.assign(input.claims[0] ?? {}, { tier: 'maybe' });
    Object.assign(input.nodes[0] ?? {}, { chain_tier: 9 });
    const error = (() => {
      try {
        parseBundle(input);
      } catch (caught) {
        return caught;
      }
      return undefined;
    })();
    expect(error).toBeInstanceOf(BundleParseError);
    expect((error as Error).message).toContain('claims.0.tier');
    expect((error as Error).message).toContain('nodes.0.chain_tier: must be 0, 1, 2, 3 or null');
  });
});

describe('parseIndex', () => {
  it('accepts a list of id, title and subtitle', () => {
    expect(parseIndex([{ id: 'a', title: 'A', subtitle: 'Sub' }])).toEqual([
      { id: 'a', title: 'A', subtitle: 'Sub' },
    ]);
  });

  it('rejects an empty id and extra keys', () => {
    expect(() => parseIndex([{ id: '', title: 'A', subtitle: 'Sub' }])).toThrow(/0\.id/);
    expect(() => parseIndex([{ id: 'a', title: 'A', subtitle: 'Sub', extra: true }])).toThrow(
      /0: Unrecognized key/,
    );
  });

  it('rejects an id outside the id pattern and a blank title', () => {
    expect(() => parseIndex([{ id: 'bad id', title: 'A', subtitle: 'Sub' }])).toThrow(/0\.id/);
    expect(() => parseIndex([{ id: 'a', title: '  ', subtitle: 'Sub' }])).toThrow(/0\.title/);
  });

  it('rejects two entries with the same id', () => {
    expect(() =>
      parseIndex([
        { id: 'a', title: 'A', subtitle: 'Sub' },
        { id: 'a', title: 'B', subtitle: 'Sub' },
      ]),
    ).toThrow(/1\.id: duplicate product id "a"/);
  });

  it('rejects a non-array', () => {
    expect(() => parseIndex({ id: 'a' })).toThrow(BundleParseError);
  });
});

// The zod schema and the hand-written Bundle type must describe the same shape. This assignment fails tsc when they drift.
const schemaMatchesType: SchemaMatchesBundleType = true;
describe('schema and Bundle type', () => {
  it('describe the same shape (checked at compile time)', () => {
    expect(schemaMatchesType).toBe(true);
  });
});
