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
