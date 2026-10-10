import { describe, expect, it } from 'vitest';
import { BundleParseError, parseBundle, parseIndex } from './schema';
import { testBikeBundle } from '../test/fixtures/bundle';

const minimal = {
  schema_version: '2.0',
  id: 'minimal',
  title: 'Minimal',
  subtitle: 'Only required keys',
  researched_at: '2026-01-01',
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

describe('parseBundle', () => {
  it('accepts the minimal valid bundle', () => {
    expect(parseBundle(minimal).id).toBe('minimal');
  });

  it('accepts the shared test fixture unchanged', () => {
    expect(parseBundle(structuredClone(testBikeBundle))).toEqual(testBikeBundle);
  });

  it('rejects a missing required key and names its path', () => {
    const rest: Record<string, unknown> = { ...testBikeBundle };
    delete rest.researched_at;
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

  it('rejects a source url that is a string but not an http(s) URL', () => {
    for (const url of ['', 'not a url', 'ftp://example.test/file', 'javascript:alert(1)']) {
      const input = structuredClone(testBikeBundle);
      Object.assign(input.sources[0] ?? {}, { url });
      expect(issuesFor(input), url).toEqual(['sources.0.url']);
    }
  });

  it('rejects a snapshot original_url that is not an http(s) URL', () => {
    const input = structuredClone(testBikeBundle);
    Object.assign(input.snapshots[0] ?? {}, { original_url: 'ftp://example.test/page' });
    expect(issuesFor(input)).toEqual(['snapshots.0.original_url']);
  });

  it('rejects a source url that is absent rather than null', () => {
    const input = structuredClone(testBikeBundle);
    const source: Record<string, unknown> = { ...input.sources[0] };
    delete source.url;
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
    delete part.node_id;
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
    expect(() => parseIndex([{ id: 'a', title: 'A', subtitle: 'Sub', extra: true }])).toThrow(/0/);
  });

  it('rejects a non-array', () => {
    expect(() => parseIndex({ id: 'a' })).toThrow(BundleParseError);
  });
});
