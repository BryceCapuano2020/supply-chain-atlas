import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';
import { testKettleBundle } from '../test/fixtures/kettle';

import { BundleParseError, parseBundle, parseIndex } from './schema';
import { validateBundle } from './validate';

import type { Bundle } from './types';

function edited(base: Bundle, change: (bundle: Bundle) => void): Record<string, unknown> {
  const copy = structuredClone(base);
  change(copy);
  return copy as unknown as Record<string, unknown>;
}

/** The paths the zod schema reports for an input, or an empty list when it parses. */
function zodPaths(input: unknown): string[] {
  try {
    parseBundle(input);
    return [];
  } catch (error) {
    if (error instanceof BundleParseError) {
      return error.issues.map((issue) => issue.path);
    }
    throw error;
  }
}

/** A schema 2.0 bundle: the test bike with the catalog fields and lead claims removed. */
function asVersion2(): Record<string, unknown> {
  return edited(testBikeBundle, (bundle) => {
    bundle.schema_version = '2.0';
    delete bundle.number;
    delete bundle.category;
    delete bundle.summary;
    delete bundle.revised_at;
    delete bundle.journey;
    for (const node of bundle.nodes) {
      delete node.lead_claim_ids;
      delete node.registry_id;
      delete node.place_registry_id;
      delete node.registry;
      delete node.registry_reason;
    }
    for (const place of bundle.places) {
      delete place.registry_id;
      delete place.registry;
      delete place.registry_reason;
    }
  });
}

describe('the two fixture items', () => {
  it('both parse and pass the integrity checks', () => {
    expect(validateBundle(parseBundle(testBikeBundle))).toEqual([]);
    expect(validateBundle(parseBundle(testKettleBundle))).toEqual([]);
  });

  it('the kettle is a different kind of object, with its own view box and catalog number', () => {
    expect(testKettleBundle.illustration.view_box).not.toEqual(
      testBikeBundle.illustration.view_box,
    );
    expect(testKettleBundle.number).not.toBe(testBikeBundle.number);
    expect(testKettleBundle.category).not.toBe(testBikeBundle.category);
  });
});

describe('schema 2.0 and 2.1 key sets', () => {
  it('accepts a 2.0 bundle that has none of the catalog fields', () => {
    expect(zodPaths(asVersion2())).toEqual([]);
    expect(validateBundle(parseBundle(asVersion2()))).toEqual([]);
  });

  it.each(['number', 'category', 'summary', 'revised_at', 'journey'])(
    'refuses %s in a 2.0 bundle',
    (field) => {
      const input = asVersion2();
      input[field] = field === 'number' ? 1 : field === 'journey' ? testBikeBundle.journey : 'x';
      expect(zodPaths(input)).toContain(field);
    },
  );

  it('refuses lead claims on a node in a 2.0 bundle', () => {
    const input = asVersion2() as { nodes: { lead_claim_ids?: string[] }[] };
    if (input.nodes[1]) {
      input.nodes[1].lead_claim_ids = ['c-frame-spec'];
    }
    expect(zodPaths(input)).toContain('nodes.1.lead_claim_ids');
  });

  it('requires the four catalog fields in a 2.1 bundle', () => {
    for (const field of ['number', 'category', 'summary', 'revised_at']) {
      const input = edited(testBikeBundle, (bundle) => {
        Reflect.deleteProperty(bundle, field);
      });
      expect(zodPaths(input)).toContain(field);
    }
  });

  it('rejects a schema_version this reader does not know', () => {
    expect(zodPaths(edited(testBikeBundle, (b) => (b.schema_version = '2.3' as '2.1')))).toEqual([
      'schema_version',
    ]);
  });
});

describe('number, category and summary', () => {
  it.each([0, -3, 1.5, Number.NaN, 10000])('refuses the catalog number %s', (number) => {
    expect(zodPaths(edited(testBikeBundle, (b) => (b.number = number)))).toContain('number');
  });

  it('accepts the bounds of the summary length, twenty and one hundred and sixty characters', () => {
    const twenty = `${'a'.repeat(19)}.`;
    const hundredSixty = `${'a'.repeat(159)}.`;
    expect(zodPaths(edited(testBikeBundle, (b) => (b.summary = twenty)))).toEqual([]);
    expect(zodPaths(edited(testBikeBundle, (b) => (b.summary = hundredSixty)))).toEqual([]);
  });

  it('counts code points, so an astral character counts once', () => {
    // U+1D400 is a mathematical bold capital A: a letter outside the basic plane, two UTF-16 units.
    const summary = `${'\u{1D400}'.repeat(19)}.`;
    expect(Array.from(summary)).toHaveLength(20);
    expect(zodPaths(edited(testBikeBundle, (b) => (b.summary = summary)))).toEqual([]);
  });

  it.each([
    ['19 characters', `${'a'.repeat(18)}.`],
    ['161 characters', `${'a'.repeat(160)}.`],
    ['no closing mark', 'A carbon road bike sold in San Francisco'],
    ['two sentences', 'One sentence here. And another one follows.'],
    ['a line break', 'First line of the text.\nSecond line here.'],
    ['no letter or digit', '!!!!!!!!!!!!!!!!!!!!!!'],
  ])('refuses a summary of %s', (_label, summary) => {
    expect(zodPaths(edited(testBikeBundle, (b) => (b.summary = summary)))).toContain('summary');
  });

  it('accepts a category of forty characters and refuses forty-one', () => {
    expect(zodPaths(edited(testBikeBundle, (b) => (b.category = 'c'.repeat(40))))).toEqual([]);
    expect(zodPaths(edited(testBikeBundle, (b) => (b.category = 'c'.repeat(41))))).toContain(
      'category',
    );
    expect(zodPaths(edited(testBikeBundle, (b) => (b.category = '')))).toContain('category');
  });
});

describe('revised_at and journey titles', () => {
  it('refuses a revision earlier than the research, as an integrity finding', () => {
    const input = edited(testBikeBundle, (b) => (b.revised_at = '2026-01-01T00:00:00Z'));
    expect(validateBundle(parseBundle(input))).toContain(
      'revised_at: may not be earlier than researched_at',
    );
  });

  it('accepts a revision equal to the research time', () => {
    const input = edited(testBikeBundle, (b) => (b.revised_at = b.researched_at));
    expect(validateBundle(parseBundle(input))).toEqual([]);
  });

  it('refuses a journey title over sixty characters, and a journey without both titles', () => {
    const long = edited(testBikeBundle, (b) => {
      b.journey = { explode_title: 'T'.repeat(61), overview_title: 'Overview' };
    });
    expect(zodPaths(long)).toContain('journey.explode_title');
    const short = edited(testBikeBundle, (b) => {
      b.journey = { explode_title: 'Only one' } as unknown as Bundle['journey'];
    });
    expect(zodPaths(short)).toContain('journey.overview_title');
  });
});

describe('lead claims (N5, N6)', () => {
  it('refuses more than three lead claims and any repeat', () => {
    const many = edited(testKettleBundle, (b) => {
      const body = b.nodes.find((node) => node.id === 'heating_element');
      if (body) {
        body.lead_claim_ids = [
          'element-listed',
          'element-maker-claim',
          'element-process-claim',
          'nichrome-industry',
        ];
      }
    });
    expect(zodPaths(many)).toContain('nodes.1.lead_claim_ids');
    const repeat = edited(testKettleBundle, (b) => {
      const body = b.nodes.find((node) => node.id === 'heating_element');
      if (body) {
        body.lead_claim_ids = ['element-listed', 'element-listed'];
      }
    });
    expect(zodPaths(repeat)).toContain('nodes.1.lead_claim_ids');
  });

  it('refuses a lead claim that names no claim, one about an unconnected node, and an unknown one', () => {
    const bundle = structuredClone(testKettleBundle);
    const body = bundle.nodes.find((node) => node.id === 'body');
    if (!body) throw new Error('fixture has no body node');
    body.lead_claim_ids = ['no-such-claim', 'element-listed', 'body-listed'];
    const problems = validateBundle(bundle).join('\n');
    expect(problems).toMatch(/nodes\.2\.lead_claim_ids\.0: unknown claim "no-such-claim"/);
    expect(problems).toMatch(/nodes\.2\.lead_claim_ids\.1: a lead claim must be about/);
  });

  it('refuses a lead claim whose status is unknown', () => {
    const bundle = structuredClone(testKettleBundle);
    const claim = bundle.claims.find((item) => item.id === 'body-listed');
    if (!claim) throw new Error('fixture has no body-listed claim');
    claim.status = 'unknown';
    expect(validateBundle(bundle).some((problem) => problem.includes('status unknown'))).toBe(true);
  });

  it('refuses a hero node with no lead claim, and an empty lead list', () => {
    const bundle = structuredClone(testKettleBundle);
    const body = bundle.nodes.find((node) => node.id === 'body');
    if (!body) throw new Error('fixture has no body node');
    body.lead_claim_ids = [];
    expect(validateBundle(bundle)).toContain(
      'hero_node_ids.1: hero node "body" needs at least one lead claim',
    );
  });

  it('does not require leads on a 2.0 bundle', () => {
    expect(validateBundle(parseBundle(asVersion2()))).toEqual([]);
  });
});

describe('parseIndex with the catalog fields', () => {
  it('accepts an index row that mirrors the bundle, and refuses a row with a bad number', () => {
    const row = {
      id: 'test-bike',
      title: 'Test Bike',
      subtitle: 'A fictional bicycle',
      number: 99,
      category: 'Fictional test object',
      summary: 'A fictional bicycle used only as a test fixture, with one frame and one wheelset.',
      researched_at: '2026-01-20T09:00:00Z',
      revised_at: '2026-01-21T09:00:00Z',
    };
    expect(parseIndex([row])).toEqual([row]);
    expect(() => parseIndex([{ ...row, number: 0 }])).toThrow(BundleParseError);
  });
});
