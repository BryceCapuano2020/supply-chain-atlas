import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';

import { validateBundle } from './validate';

import type { Bundle } from './types';

type Mutation = (bundle: Bundle) => void;

function mutated(...mutations: Mutation[]): Bundle {
  const bundle = structuredClone(testBikeBundle);
  for (const mutate of mutations) {
    mutate(bundle);
  }
  return bundle;
}

const at = <T>(items: T[], index: number): T => {
  const item = items[index];
  if (item === undefined) throw new Error(`fixture has no item at ${index}`);
  return item;
};

/** Each case breaks one rule and names the message it must produce. */
const cases: { name: string; bundle: () => Bundle; expect: RegExp }[] = [
  {
    name: 'duplicate node id',
    bundle: () => mutated((b) => b.nodes.push(structuredClone(at(b.nodes, 1)))),
    expect: /nodes\.6\.id: duplicate id "frame"/,
  },
  {
    name: 'duplicate claim id',
    bundle: () => mutated((b) => b.claims.push(structuredClone(at(b.claims, 0)))),
    expect: /claims\.7\.id: duplicate id "c-frame-spec"/,
  },
  {
    name: 'duplicate source id',
    bundle: () => mutated((b) => b.sources.push(structuredClone(at(b.sources, 0)))),
    expect: /sources\.2\.id: duplicate id "src-brand"/,
  },
  {
    name: 'duplicate snapshot id',
    bundle: () => mutated((b) => b.snapshots.push(structuredClone(at(b.snapshots, 0)))),
    expect: /snapshots\.2\.id: duplicate id "snap-brand"/,
  },
  {
    name: 'duplicate edge id',
    bundle: () => mutated((b) => b.edges.push(structuredClone(at(b.edges, 0)))),
    expect: /edges\.5\.id: duplicate id "e-frame-bike"/,
  },
  {
    name: 'duplicate place id',
    bundle: () => mutated((b) => b.places.push(structuredClone(at(b.places, 0)))),
    expect: /places\.\d+\.id: duplicate id "pl-assembly"/,
  },
  {
    name: 'duplicate process id',
    bundle: () => mutated((b) => b.processes.push(structuredClone(at(b.processes, 0)))),
    expect: /processes\.2\.id: duplicate id "ps-weld"/,
  },
  {
    name: 'duplicate route id',
    bundle: () => mutated((b) => b.routes.push(structuredClone(at(b.routes, 0)))),
    expect: /routes\.2\.id: duplicate id "rt-frame-to-assembly"/,
  },
  {
    name: 'duplicate chapter id',
    bundle: () => mutated((b) => b.chapters.push(structuredClone(at(b.chapters, 0)))),
    expect: /chapters\.1\.id: duplicate id "ch-frame"/,
  },
  {
    name: 'duplicate gap id',
    bundle: () => mutated((b) => b.gaps.push(structuredClone(at(b.gaps, 0)))),
    expect: /gaps\.1\.id: duplicate id "gap-rims"/,
  },
  {
    name: 'duplicate illustration group_id',
    bundle: () =>
      mutated((b) => {
        at(b.illustration.parts, 2).group_id = 'frame';
      }),
    expect: /illustration\.parts\.2\.group_id: duplicate group_id "frame"/,
  },
  {
    name: 'node claim id that is not a claim',
    bundle: () =>
      mutated((b) => {
        at(b.nodes, 1).claim_ids.push('c-ghost');
      }),
    expect: /nodes\.1\.claim_ids\.2: unknown claim "c-ghost"/,
  },
  {
    name: 'node chain_tier that does not match its kind',
    bundle: () =>
      mutated((b) => {
        at(b.nodes, 1).chain_tier = 2;
      }),
    expect: /nodes\.1\.chain_tier: a component node must have chain_tier 1/,
  },
  {
    name: 'facility with chain_tier 0',
    bundle: () =>
      mutated((b) => {
        at(b.nodes, 3).chain_tier = 0;
      }),
    expect: /nodes\.3\.chain_tier: a facility node must have chain_tier 2 or 3/,
  },
  {
    name: 'claim subject that is not a node',
    bundle: () =>
      mutated((b) => {
        at(b.claims, 0).subject_id = 'ghost';
      }),
    expect: /claims\.0\.subject_id: unknown node "ghost"/,
  },
  {
    name: 'claim whose subject node does not list it',
    bundle: () =>
      mutated((b) => {
        const frame = b.nodes.find((node) => node.id === 'frame');
        if (!frame) throw new Error('fixture has no frame');
        frame.claim_ids = frame.claim_ids.filter((id) => id !== 'c-frame-spec');
      }),
    expect: /claims\.0\.subject_id: subject node must list this claim in claim_ids/,
  },
  {
    name: 'probable tier on a documented claim',
    bundle: () =>
      mutated((b) => {
        at(b.claims, 0).tier = 'probable';
      }),
    expect: /claims\.0\.tier: tier 'probable' must coincide with status 'industry_typical'/,
  },
  {
    name: 'industry scope on a cited claim',
    bundle: () =>
      mutated((b) => {
        at(b.claims, 0).scope = 'industry_context';
      }),
    expect: /claims\.0\.tier: tier 'probable' must coincide with scope 'industry_context'/,
  },
  {
    name: 'probable claim pinned on a facility',
    bundle: () =>
      mutated((b) => {
        const claim = at(b.claims, 2);
        Object.assign(claim, {
          tier: 'probable',
          status: 'industry_typical',
          scope: 'industry_context',
        });
      }),
    expect:
      /claims\.2\.subject_id: industry-level \(probable\) claims may not sit on a firm or plant/,
  },
  {
    name: 'sourced claim with no citation',
    bundle: () =>
      mutated((b) => {
        at(b.claims, 0).citations = [];
      }),
    expect: /claims\.0\.citations: a sourced claim must cite at least one source/,
  },
  {
    name: 'citation to an unknown source',
    bundle: () =>
      mutated((b) => {
        at(at(b.claims, 0).citations, 0).source_id = 'src-missing';
      }),
    expect: /claims\.0\.citations\.0\.source_id: unknown source "src-missing"/,
  },
  {
    name: 'citation to an unknown snapshot',
    bundle: () =>
      mutated((b) => {
        at(at(b.claims, 0).citations, 0).snapshot_id = 'snap-missing';
      }),
    expect: /claims\.0\.citations\.0\.snapshot_id: unknown snapshot "snap-missing"/,
  },
  {
    name: 'citation whose snapshot belongs to another source',
    bundle: () =>
      mutated((b) => {
        at(at(b.claims, 0).citations, 0).source_id = 'src-industry';
      }),
    expect: /claims\.0\.citations\.0\.snapshot_id: snapshot belongs to a different source/,
  },
  {
    name: 'quote that is not in the snapshot',
    bundle: () =>
      mutated((b) => {
        at(at(b.claims, 0).citations, 0).quote = 'words the page never says';
      }),
    expect: /claims\.0\.citations\.0\.quote: quote is not found in snapshot "snap-brand"/,
  },
  {
    name: 'premise that is not a claim',
    bundle: () =>
      mutated((b) => {
        at(b.claims, 0).premise_claim_ids = ['c-ghost'];
      }),
    expect: /claims\.0\.premise_claim_ids\.0: unknown claim "c-ghost"/,
  },
  {
    name: 'conflict that is not a claim',
    bundle: () =>
      mutated((b) => {
        at(b.claims, 0).conflicts_with = ['c-ghost'];
      }),
    expect: /claims\.0\.conflicts_with\.0: unknown claim "c-ghost"/,
  },
  {
    name: 'conflict that is not reciprocal',
    bundle: () =>
      mutated((b) => {
        at(b.claims, 0).conflicts_with = ['c-frame-ship'];
      }),
    expect: /claims\.0\.conflicts_with\.0: conflict links must be reciprocal/,
  },
  {
    name: 'claim that conflicts with itself',
    bundle: () =>
      mutated((b) => {
        at(b.claims, 0).conflicts_with = ['c-frame-spec'];
      }),
    expect: /claims\.0\.conflicts_with\.0: a claim may not conflict with itself/,
  },
  {
    name: 'null url on a manufacturer source',
    bundle: () =>
      mutated((b) => {
        at(b.sources, 0).url = null;
      }),
    expect: /sources\.0\.url: url may be null only for owner_statement and owner_anecdote/,
  },
  {
    name: 'snapshot whose source does not exist',
    bundle: () =>
      mutated((b) => {
        at(b.snapshots, 0).source_id = 'src-missing';
      }),
    expect: /snapshots\.0\.source_id: unknown source "src-missing"/,
  },
  {
    name: 'snapshot url that differs from its source',
    bundle: () =>
      mutated((b) => {
        at(b.snapshots, 0).original_url = 'https://example.test/other';
      }),
    expect: /snapshots\.0\.original_url: must equal the url of its source/,
  },
  {
    name: 'edge with no claims',
    bundle: () =>
      mutated((b) => {
        at(b.edges, 0).claim_ids = [];
      }),
    expect: /edges\.0\.claim_ids: every edge must link at least one supporting claim/,
  },
  {
    name: 'edge claim that is not a claim',
    bundle: () =>
      mutated((b) => {
        at(b.edges, 0).claim_ids = ['c-ghost'];
      }),
    expect: /edges\.0\.claim_ids\.0: unknown claim "c-ghost"/,
  },
  {
    name: 'edge claim about a node that is not an endpoint',
    bundle: () =>
      mutated((b) => {
        at(b.edges, 0).claim_ids = ['c-company'];
      }),
    expect: /edges\.0\.claim_ids\.0: an edge may only link claims about its endpoint nodes/,
  },
  {
    name: 'edge that points at its own node',
    bundle: () =>
      mutated((b) => {
        at(b.edges, 0).target = at(b.edges, 0).source;
      }),
    expect: /edges\.0: an edge may not point at its own node/,
  },
  {
    name: 'edge with an unknown endpoint',
    bundle: () =>
      mutated((b) => {
        at(b.edges, 0).source = 'ghost';
      }),
    expect: /edges\.0\.source: unknown node "ghost"/,
  },
  {
    name: 'edge with a probable claim that joins an actor',
    bundle: () =>
      mutated((b) => {
        at(b.edges, 1).source = 'test_cycle';
      }),
    expect: /edges\.1: an edge with any probable claim may not join an actor or facility/,
  },
  {
    name: 'place that lists no existing node',
    bundle: () =>
      mutated((b) => {
        at(b.places, 0).node_ids = ['ghost'];
      }),
    expect: /places\.0\.node_ids: every place must list at least one existing node/,
  },
  {
    name: 'place with an unknown claim',
    bundle: () =>
      mutated((b) => {
        at(b.places, 0).claim_ids = ['c-ghost'];
      }),
    expect: /places\.0\.claim_ids\.0: unknown claim "c-ghost"/,
  },
  {
    name: 'place reached only by probable claims pinned to a city',
    bundle: () =>
      mutated((b) => {
        at(b.places, 2).precision = 'city';
      }),
    expect: /places\.2\.precision: a place reached only by probable claims must have precision/,
  },
  {
    name: 'process on an unknown node',
    bundle: () =>
      mutated((b) => {
        at(b.processes, 0).node_id = 'ghost';
      }),
    expect: /processes\.0\.node_id: unknown node "ghost"/,
  },
  {
    name: 'process on an unknown place',
    bundle: () =>
      mutated((b) => {
        at(b.processes, 0).place_id = 'pl-ghost';
      }),
    expect: /processes\.0\.place_id: unknown place "pl-ghost"/,
  },
  {
    name: 'process with no claims',
    bundle: () =>
      mutated((b) => {
        at(b.processes, 0).claim_ids = [];
      }),
    expect: /processes\.0\.claim_ids: must list at least one claim/,
  },
  {
    name: 'two process steps with the same order on one node',
    bundle: () =>
      mutated((b) => {
        b.processes.push({ ...structuredClone(at(b.processes, 0)), id: 'ps-weld-2' });
      }),
    expect: /processes\.2\.order: order 1 is used twice for node "frame"/,
  },
  {
    name: 'route to an unknown place',
    bundle: () =>
      mutated((b) => {
        at(b.routes, 0).to_place_id = 'pl-ghost';
      }),
    expect: /routes\.0\.to_place_id: unknown place "pl-ghost"/,
  },
  {
    name: 'route that joins a place to itself',
    bundle: () =>
      mutated((b) => {
        at(b.routes, 0).to_place_id = at(b.routes, 0).from_place_id;
      }),
    expect: /routes\.0: a route must join two different places/,
  },
  {
    name: 'route with no nodes',
    bundle: () =>
      mutated((b) => {
        at(b.routes, 0).node_ids = [];
      }),
    expect: /routes\.0\.node_ids: must list at least one node/,
  },
  {
    name: 'route with no claims',
    bundle: () =>
      mutated((b) => {
        at(b.routes, 0).claim_ids = [];
      }),
    expect: /routes\.0\.claim_ids: must list at least one claim/,
  },
  {
    name: 'cited route whose claim is probable',
    bundle: () =>
      mutated((b) => {
        at(b.routes, 1).tier = 'cited';
      }),
    expect: /routes\.1\.tier: must be 'probable'/,
  },
  {
    name: 'probable route over cited claims only',
    bundle: () =>
      mutated((b) => {
        at(b.routes, 0).tier = 'probable';
      }),
    expect: /routes\.0\.tier: must be 'cited'/,
  },
  {
    name: 'hero list that is empty',
    bundle: () =>
      mutated((b) => {
        b.hero_node_ids = [];
      }),
    expect: /hero_node_ids: must list at least one component node/,
  },
  {
    name: 'hero node that does not exist',
    bundle: () =>
      mutated((b) => {
        b.hero_node_ids = ['nope'];
      }),
    expect: /hero_node_ids\.0: unknown node "nope"/,
  },
  {
    name: 'hero node that is not a component',
    bundle: () =>
      mutated((b) => {
        b.hero_node_ids = ['bike'];
      }),
    expect: /hero_node_ids\.0: hero nodes must be component nodes/,
  },
  {
    name: 'hero node with no illustration part',
    bundle: () =>
      mutated((b) => {
        b.illustration.parts = b.illustration.parts.filter((part) => part.node_id !== 'frame');
      }),
    expect: /hero_node_ids\.0: hero node "frame" needs at least one illustration part/,
  },
  {
    name: 'illustration part on an actor',
    bundle: () =>
      mutated((b) => {
        at(b.illustration.parts, 0).node_id = 'test_cycle';
      }),
    expect: /illustration\.parts\.0\.node_id: parts must belong to a product or component/,
  },
  {
    name: 'illustration part on an unknown node',
    bundle: () =>
      mutated((b) => {
        at(b.illustration.parts, 0).node_id = 'ghost';
      }),
    expect: /illustration\.parts\.0\.node_id: unknown node "ghost"/,
  },
  {
    name: 'chapter that names an unknown node',
    bundle: () =>
      mutated((b) => {
        at(b.chapters, 0).node_ids = ['ghost'];
      }),
    expect: /chapters\.0\.node_ids\.0: unknown node "ghost"/,
  },
  {
    name: 'chapter that names an unknown claim',
    bundle: () =>
      mutated((b) => {
        at(b.chapters, 0).claim_ids = ['c-ghost'];
      }),
    expect: /chapters\.0\.claim_ids\.0: unknown claim "c-ghost"/,
  },
  {
    name: 'gap that names an unknown node',
    bundle: () =>
      mutated((b) => {
        at(b.gaps, 0).node_ids = ['ghost'];
      }),
    expect: /gaps\.0\.node_ids\.0: unknown node "ghost"/,
  },
];

describe('validateBundle', () => {
  it('returns no problems for the test fixture', () => {
    expect(validateBundle(testBikeBundle)).toEqual([]);
  });

  it.each(cases)('reports $name', ({ bundle, expect: pattern }) => {
    const problems = validateBundle(bundle());
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.some((problem) => pattern.test(problem))).toBe(true);
  });

  it('accepts a null url only on owner statements and owner anecdotes', () => {
    const bundle = mutated((b) => {
      const owner = at(b.sources, 0);
      owner.kind = 'owner_statement';
      owner.url = null;
      at(b.snapshots, 0).original_url = null;
      // A claim that cites the owner's statement is an owner's claim, not a manufacturer's.
      for (const claim of b.claims) {
        if (
          claim.status === 'manufacturer_claim' &&
          claim.citations.some((c) => c.source_id === owner.id)
        ) {
          claim.status = 'owner_reported';
        }
      }
    });
    expect(validateBundle(bundle)).toEqual([]);
  });

  it('reports every problem, not only the first', () => {
    const problems = validateBundle(
      mutated(
        (b) => {
          at(b.edges, 0).source = 'ghost';
        },
        (b) => {
          b.hero_node_ids = [];
        },
      ),
    );
    expect(problems.some((problem) => problem.startsWith('edges.0.source'))).toBe(true);
    expect(problems.some((problem) => problem.startsWith('hero_node_ids'))).toBe(true);
  });
});
