import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';

import { buildJourney, NO_SOURCE_LINE } from './buildJourney';

import type { JourneyStep } from './buildJourney';
import type { Bundle } from '../../contract/types';

const FRAME_SPEC = 'The Test Bike frame is a 6061 aluminium alloy frame.';
const FRAME_PLANT = 'The Test Frame Plant welds the frame tubes for Test Cycle Co.';
const BIKE_ASSEMBLED = 'The Test Bike is assembled by Test Cycle Co.';
const MATERIAL_INDUSTRY =
  'Road bike frames are typically made from 6061 aluminium. Industry-level, not confirmed for the Test Bike.';
const RIM_INDUSTRY =
  'Road bike rims are typically alloy or carbon. Industry-level, not confirmed for the Test Bike.';
const RIM_GAP = 'Rim supplier not named';

function withBundle(patch: Partial<Bundle>): Bundle {
  return { ...structuredClone(testBikeBundle), ...patch };
}

function withoutClaims(bundle: Bundle): Bundle {
  return {
    ...structuredClone(bundle),
    claims: [],
    nodes: bundle.nodes.map((node) => ({ ...node, claim_ids: [] })),
    edges: bundle.edges.map((edge) => ({ ...edge, claim_ids: [] })),
    routes: bundle.routes.map((route) => ({ ...route, claim_ids: [] })),
    processes: bundle.processes.map((step) => ({ ...step, claim_ids: [] })),
    places: bundle.places.map((place) => ({ ...place, claim_ids: [] })),
  };
}

function stepById(steps: readonly JourneyStep[], id: string): JourneyStep {
  const step = steps.find((item) => item.id === id);
  if (step === undefined) {
    throw new Error(`no step ${id}`);
  }
  return step;
}

function expectReferencesResolve(bundle: Bundle, steps: readonly JourneyStep[]): void {
  const claimIds = new Set(bundle.claims.map((claim) => claim.id));
  const nodeIds = new Set(bundle.nodes.map((node) => node.id));
  const placeIds = new Set(bundle.places.map((place) => place.id));
  const routeIds = new Set(bundle.routes.map((route) => route.id));

  for (const step of steps) {
    expect(step.claimIds.filter((id) => !claimIds.has(id))).toEqual([]);
    expect(step.nodeIds.filter((id) => !nodeIds.has(id))).toEqual([]);
    expect(step.placeIds.filter((id) => !placeIds.has(id))).toEqual([]);
    expect(step.routeIds.filter((id) => !routeIds.has(id))).toEqual([]);
    expect(step.nodeId === null || nodeIds.has(step.nodeId)).toBe(true);
    expect(new Set(step.claimIds).size).toBe(step.claimIds.length);
  }
}

describe('buildJourney on the test bike bundle', () => {
  const steps = buildJourney(testBikeBundle);

  it('orders intro, exploded view, part and materials steps, then overview', () => {
    expect(steps.map((step) => step.id)).toEqual([
      'intro',
      'explode',
      'part-frame',
      'materials-frame',
      'part-wheelset',
      'overview',
    ]);
  });

  it('gives every step a unique id', () => {
    const ids = steps.map((step) => step.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('builds a part step from the upstream maker, its place and the routes that mention it', () => {
    expect(stepById(steps, 'part-frame')).toEqual({
      id: 'part-frame',
      kind: 'part',
      nodeId: 'frame',
      eyebrow: 'Part 1 of 2',
      title: 'Frame',
      body: [BIKE_ASSEMBLED, FRAME_SPEC],
      lines: [
        { text: BIKE_ASSEMBLED, tier: 'cited', status: 'manufacturer_claim' },
        { text: FRAME_SPEC, tier: 'cited', status: 'manufacturer_claim' },
      ],
      claimIds: [
        'c-frame-spec',
        'c-frame-ship',
        'c-frame-plant',
        'c-material-industry',
        'c-bike-assembled',
      ],
      nodeIds: ['frame', 'frame_plant'],
      placeIds: ['pl-plant', 'pl-assembly', 'pl-mill'],
      routeIds: ['rt-frame-to-assembly', 'rt-material-to-plant'],
      // The tier is the tier of the statements the caption shows: both are cited.
      tier: 'cited',
    });
  });

  it('builds the materials step from tier-3 nodes, their routes and the hero process steps', () => {
    expect(stepById(steps, 'materials-frame')).toEqual({
      id: 'materials-frame',
      kind: 'materials',
      nodeId: 'frame',
      eyebrow: 'Materials',
      title: 'Frame',
      body: [FRAME_PLANT, MATERIAL_INDUSTRY],
      lines: [
        {
          text: 'The Test Frame Plant welds the frame tubes for Test Cycle Co.',
          tier: 'cited',
          status: 'manufacturer_claim',
        },
        {
          text: 'Road bike frames are typically made from 6061 aluminium. Industry-level, not confirmed for the Test Bike.',
          tier: 'probable',
          status: 'industry_typical',
        },
      ],
      claimIds: ['c-material-industry', 'c-frame-plant'],
      nodeIds: ['material_aluminium'],
      placeIds: ['pl-mill', 'pl-plant'],
      routeIds: ['rt-material-to-plant'],
      tier: 'probable',
    });
  });

  it('gives a hero with no upstream chain a part step with its gap, and no materials step', () => {
    expect(stepById(steps, 'part-wheelset')).toEqual({
      id: 'part-wheelset',
      kind: 'part',
      nodeId: 'wheelset',
      eyebrow: 'Part 2 of 2',
      title: 'Wheelset',
      body: [RIM_INDUSTRY, RIM_GAP],
      lines: [
        {
          text: 'Road bike rims are typically alloy or carbon. Industry-level, not confirmed for the Test Bike.',
          tier: 'probable',
          status: 'industry_typical',
        },
        { text: 'Rim supplier not named', tier: null },
      ],
      claimIds: ['c-wheel-industry'],
      nodeIds: ['wheelset'],
      placeIds: [],
      routeIds: [],
      tier: 'probable',
    });
    expect(steps.some((step) => step.id === 'materials-wheelset')).toBe(false);
  });

  it('derives the step tier from the statements shown: null without any, probable if one is probable', () => {
    expect(stepById(steps, 'intro').tier).toBeNull();
    expect(stepById(steps, 'explode').tier).toBeNull();
    expect(stepById(steps, 'part-wheelset').tier).toBe('probable');
    // The overview's two shown statements are both cited, so its tier is cited, whatever sits behind it.
    expect(stepById(steps, 'overview').tier).toBe('cited');
  });

  it('never labels a step probable when the statements it shows are cited', () => {
    for (const step of steps) {
      const shown = step.lines.filter((line) => line.tier !== null);
      const expected = shown.some((line) => line.tier === 'probable')
        ? 'probable'
        : shown.length > 0
          ? 'cited'
          : null;
      expect(step.tier).toBe(expected);
    }
  });

  it('derives tier cited when every collected claim is cited', () => {
    const citedOnly = buildJourney(
      withBundle({
        routes: testBikeBundle.routes.filter((route) => route.id !== 'rt-material-to-plant'),
      }),
    );

    expect(stepById(citedOnly, 'part-frame')).toMatchObject({
      tier: 'cited',
      placeIds: ['pl-plant', 'pl-assembly'],
      routeIds: ['rt-frame-to-assembly'],
    });
  });

  it('shows at most two claim statements, cited first', () => {
    expect(stepById(steps, 'overview').body).toEqual([
      'Test Cycle Co. designs bicycles.',
      BIKE_ASSEMBLED,
    ]);
    expect(stepById(steps, 'part-frame').body).not.toContain(MATERIAL_INDUSTRY);
  });

  it('puts cited statements before probable ones even when the probable claim comes first', () => {
    const reordered = buildJourney(
      withBundle({
        nodes: testBikeBundle.nodes.map((node) =>
          node.id === 'frame'
            ? { ...node, claim_ids: ['c-material-industry', 'c-frame-spec'] }
            : node,
        ),
        routes: [],
        places: [],
        edges: testBikeBundle.edges.filter((edge) => edge.id !== 'e-material-frame'),
      }),
    );

    expect(stepById(reordered, 'part-frame').body).toEqual([FRAME_SPEC, FRAME_PLANT]);
    expect(stepById(reordered, 'part-frame').tier).toBe('cited');
  });

  it('collects every node, claim, place and route in the overview', () => {
    const overview = stepById(steps, 'overview');

    expect(overview.nodeIds).toEqual(testBikeBundle.nodes.map((node) => node.id));
    expect(overview.claimIds.slice().sort()).toEqual(
      testBikeBundle.claims.map((claim) => claim.id).sort(),
    );
    expect(overview.placeIds).toEqual(testBikeBundle.places.map((place) => place.id));
    expect(overview.routeIds).toEqual(testBikeBundle.routes.map((route) => route.id));
  });

  it('takes the intro standfirst from the bundle counts and the exploded view text from the description', () => {
    expect(stepById(steps, 'intro')).toMatchObject({
      title: testBikeBundle.title,
      body: ['2 parts. 3 places we can name. 1 thing no source would tell us.'],
    });
    expect(stepById(steps, 'explode')).toMatchObject({
      title: 'Frame, Wheelset',
      body: [testBikeBundle.product_scope],
      nodeIds: ['frame', 'wheelset'],
    });
  });

  it('is deterministic', () => {
    expect(buildJourney(testBikeBundle)).toEqual(steps);
  });

  it('only uses bundle text: titles are node labels or the bundle title, body lines come from the bundle', () => {
    const titles = new Set<string>([
      testBikeBundle.title,
      ...testBikeBundle.nodes.map((n) => n.label),
    ]);
    const lines = new Set<string>([
      NO_SOURCE_LINE,
      testBikeBundle.subtitle,
      testBikeBundle.product_scope,
      ...steps.filter((step) => step.kind === 'intro').flatMap((step) => step.body),
      ...testBikeBundle.claims.map((claim) => claim.statement),
      ...testBikeBundle.gaps.map((gap) => gap.title),
    ]);

    const unknown = steps
      .filter(
        (step) => step.kind === 'part' || step.kind === 'materials' || step.kind === 'explode',
      )
      .flatMap((step) => step.title.split(', ').filter((label) => !titles.has(label)));
    expect(unknown).toEqual([]);
    for (const step of steps) {
      expect(step.body.every((line) => lines.has(line))).toBe(true);
    }
  });

  it('never leaves a body empty, and a step without claims is explained by its gaps or text', () => {
    for (const step of steps) {
      expect(step.body.length).toBeGreaterThan(0);
      expect(step.body.every((line) => line.trim().length > 0)).toBe(true);
    }
    const explanations = [
      NO_SOURCE_LINE,
      RIM_GAP,
      testBikeBundle.subtitle,
      testBikeBundle.product_scope,
      ...steps.filter((step) => step.kind === 'intro').flatMap((step) => step.body),
    ];
    for (const step of steps.filter((item) => item.claimIds.length === 0)) {
      expect(step.body.some((line) => explanations.includes(line))).toBe(true);
    }
  });
});

const danglingBundle = withBundle({
  nodes: testBikeBundle.nodes.map((node) =>
    node.id === 'frame' ? { ...node, claim_ids: [...node.claim_ids, 'c-missing'] } : node,
  ),
  routes: testBikeBundle.routes.map((route) =>
    route.id === 'rt-frame-to-assembly'
      ? { ...route, from_place_id: 'pl-nowhere', claim_ids: ['c-gone'] }
      : route,
  ),
  hero_node_ids: ['frame', 'no-such-node'],
});

const processesWithoutPlaceBundle = withBundle({
  processes: testBikeBundle.processes.map((step) => ({ ...step, place_id: null })),
});

describe('buildJourney reference integrity', () => {
  const variants: [string, Bundle][] = [
    ['the test bike', testBikeBundle],
    ['no hero nodes', withBundle({ hero_node_ids: [] })],
    ['no claims', withoutClaims(testBikeBundle)],
    ['dangling references', danglingBundle],
    ['processes without a place', processesWithoutPlaceBundle],
  ];

  for (const [name, bundle] of variants) {
    it(`every id in every step exists in the bundle (${name})`, () => {
      const steps = buildJourney(bundle);
      expectReferencesResolve(bundle, steps);
      expect(new Set(steps.map((step) => step.id)).size).toBe(steps.length);
    });
  }

  it('leaves out an unresolvable claim and place rather than carrying them into the step', () => {
    const part = stepById(buildJourney(danglingBundle), 'part-frame');

    expect(part.claimIds).not.toContain('c-missing');
    expect(part.claimIds).not.toContain('c-gone');
    expect(part.placeIds).not.toContain('pl-nowhere');
  });

  it('adds no place for a process without one and keeps the route places', () => {
    expect(stepById(buildJourney(processesWithoutPlaceBundle), 'materials-frame').placeIds).toEqual(
      ['pl-mill', 'pl-plant'],
    );
  });
});

describe('buildJourney for other bundle shapes', () => {
  it('builds a journey with no claims, marking the step tier null and saying so', () => {
    const steps = buildJourney(withoutClaims(testBikeBundle));

    expect(steps.every((step) => step.tier === null)).toBe(true);
    expect(stepById(steps, 'part-frame')).toMatchObject({
      eyebrow: 'Part 1 of 2',
      body: [NO_SOURCE_LINE],
    });
  });

  it('uses the gap title as the body of a part that has no claims but is named by a gap', () => {
    const steps = buildJourney(withoutClaims(testBikeBundle));

    expect(stepById(steps, 'part-wheelset')).toMatchObject({
      eyebrow: 'Part 2 of 2 · What we could not find out',
      body: [RIM_GAP],
    });
  });

  it('uses the gap title as the body of a materials step that has no claims', () => {
    const bundle = withoutClaims(
      withBundle({
        gaps: [
          {
            id: 'gap-material',
            title: 'Mill not named',
            description: 'No source names the mill.',
            node_ids: ['material_aluminium'],
          },
        ],
      }),
    );

    expect(stepById(buildJourney(bundle), 'materials-frame')).toMatchObject({
      body: ['Mill not named'],
      tier: null,
    });
  });

  it('keeps one part per unique hero that exists in the bundle', () => {
    const steps = buildJourney(withBundle({ hero_node_ids: ['frame', 'missing', 'frame'] }));

    expect(steps.map((step) => step.id)).toEqual([
      'intro',
      'explode',
      'part-frame',
      'materials-frame',
      'overview',
    ]);
    expect(stepById(steps, 'part-frame').eyebrow).toBe('Part 1 of 1');
  });

  it('still builds intro, explode and overview when the bundle has no heroes', () => {
    const steps = buildJourney(withBundle({ hero_node_ids: [] }));

    expect(steps.map((step) => step.id)).toEqual(['intro', 'explode', 'overview']);
    expect(stepById(steps, 'explode')).toMatchObject({ title: testBikeBundle.title, nodeIds: [] });
  });

  it('explains an empty product scope with the no-source line, and still counts the intro from the bundle', () => {
    const steps = buildJourney(withBundle({ subtitle: '  ', product_scope: '' }));

    expect(stepById(steps, 'intro').body).toEqual([
      '2 parts. 3 places we can name. 1 thing no source would tell us.',
    ]);
    expect(stepById(steps, 'explode').body).toEqual([NO_SOURCE_LINE]);
  });
});
