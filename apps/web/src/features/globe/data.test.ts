import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';
import { must } from '../../test/helpers';

import { buildGlobeData, type GlobeOptions } from './data';
import { MAX_ZOOM, MIN_ZOOM } from './framing';

import type { Bundle } from '../../contract/types';

const NONE: GlobeOptions = { activeNodeIds: [], activePlaceIds: [], activeRouteIds: [] };

function bundleWith(patch: Partial<Bundle>): Bundle {
  return { ...structuredClone(testBikeBundle), ...patch };
}

function activeIds(items: readonly { id: string; active: boolean }[]): string[] {
  return items.filter((item) => item.active).map((item) => item.id);
}

describe('buildGlobeData: points', () => {
  it('makes one point per place with its label, precision and tier', () => {
    const { points } = buildGlobeData(testBikeBundle, NONE);

    // Every located place of the bundle is a point, whatever its role; the test bundle may add places.
    expect(points.map((point) => point.id)).toEqual(
      expect.arrayContaining(['pl-assembly', 'pl-plant', 'pl-mill']),
    );
    expect(points[0]).toMatchObject({
      label: 'Test Assembly Hall',
      lat: 37.7749,
      lon: -122.4194,
      precision: 'city',
      tier: 'cited',
    });
    expect(points[2]?.tier).toBe('probable');
  });

  it('marks a place probable when it has no resolvable claims (D2)', () => {
    const bundle = bundleWith({
      places: [{ ...must(testBikeBundle.places[0], 'a place'), claim_ids: ['missing-claim'] }],
      routes: [],
      edges: [],
    });
    expect(buildGlobeData(bundle, NONE).points[0]?.tier).toBe('probable');
  });

  it('marks a place probable when any of its claims is probable, cited only if all are cited', () => {
    const place = must(testBikeBundle.places[0], 'a place');
    const mixed = bundleWith({
      places: [{ ...place, claim_ids: ['c-bike-assembled', 'c-material-industry'] }],
      routes: [],
      edges: [],
    });
    expect(buildGlobeData(mixed, NONE).points[0]?.tier).toBe('probable');

    const allCited = bundleWith({
      places: [{ ...place, claim_ids: ['c-bike-assembled', 'c-frame-plant'] }],
      routes: [],
      edges: [],
    });
    expect(buildGlobeData(allCited, NONE).points[0]?.tier).toBe('cited');
  });
});

describe('buildGlobeData: arcs', () => {
  it('takes arcs from routes and from edges between places, de-duplicated by coordinates', () => {
    const { arcs } = buildGlobeData(testBikeBundle, NONE);

    // frame -> bike and the frame route share coordinates, so they are one arc.
    // material -> frame and the material route share coordinates, so they are one arc.
    // frame_plant -> frame and test_cycle -> bike have identical coordinates and are dropped.
    // wheelset has no place, so wheelset -> bike has no arc.
    expect(arcs.map((arc) => arc.id)).toEqual(['rt-frame-to-assembly', 'rt-material-to-plant']);
  });

  it('draws each arc from upstream (the route origin) to downstream', () => {
    const [frameArc] = buildGlobeData(testBikeBundle, NONE).arcs;
    expect(frameArc?.from).toEqual({ lat: 22.5431, lon: 114.0579 });
    expect(frameArc?.to).toEqual({ lat: 37.7749, lon: -122.4194 });
  });

  it('derives an arc from an edge whose nodes have places, from the source to the target', () => {
    const bundle = bundleWith({ routes: [] });
    const { arcs } = buildGlobeData(bundle, NONE);

    const materialArc = arcs.find((arc) => arc.from.lat === 40.7128);
    expect(materialArc).toMatchObject({
      id: 'e-material-frame',
      from: { lat: 40.7128, lon: -74.006 },
      to: { lat: 22.5431, lon: 114.0579 },
      tier: 'probable',
    });
    expect(arcs.map((arc) => arc.id)).toEqual(['e-frame-bike', 'e-material-frame']);
  });

  it('uses the most precise place of each node, whatever the bundle order', () => {
    const bundle = bundleWith({
      routes: [],
      edges: [
        {
          id: 'e-supply',
          source: 'frame_plant',
          target: 'frame',
          relationship: 'made_by',
          claim_ids: ['c-frame-plant'],
        },
      ],
      places: [
        {
          id: 'pl-country',
          label: 'China',
          lat: 35.86,
          lon: 104.19,
          country: 'CN',
          precision: 'country',
          role: 'component_factory',
          claim_ids: ['c-frame-plant'],
          node_ids: ['frame_plant'],
        },
        {
          id: 'pl-site',
          label: 'Test Frame Plant',
          lat: 22.5431,
          lon: 114.0579,
          country: 'CN',
          precision: 'site',
          role: 'component_factory',
          claim_ids: ['c-frame-plant'],
          node_ids: ['frame_plant'],
        },
        {
          id: 'pl-frame',
          label: 'Frame city',
          lat: 23.13,
          lon: 113.26,
          country: 'CN',
          precision: 'city',
          role: 'component_factory',
          claim_ids: ['c-frame-plant'],
          node_ids: ['frame'],
        },
      ],
    });
    const { arcs } = buildGlobeData(bundle, NONE);
    expect(arcs).toHaveLength(1);
    expect(arcs[0]?.from).toEqual({ lat: 22.5431, lon: 114.0579 });
    expect(arcs[0]?.to).toEqual({ lat: 23.13, lon: 113.26 });
  });

  it('drops arcs whose route endpoints are missing or whose coordinates coincide', () => {
    const bundle = bundleWith({
      routes: [
        {
          id: 'rt-dangling',
          from_place_id: 'pl-plant',
          to_place_id: 'pl-nowhere',
          mode: 'road',
          node_ids: ['frame'],
          claim_ids: ['c-frame-ship'],
          tier: 'cited',
        },
        {
          id: 'rt-same-spot',
          from_place_id: 'pl-plant',
          to_place_id: 'pl-plant',
          mode: 'road',
          node_ids: ['frame'],
          claim_ids: ['c-frame-ship'],
          tier: 'cited',
        },
      ],
      edges: [],
    });
    expect(buildGlobeData(bundle, NONE).arcs).toEqual([]);
  });

  it('keeps a cited arc over a probable one for the same from and to pair', () => {
    const bundle = bundleWith({
      routes: [
        {
          id: 'rt-probable',
          from_place_id: 'pl-mill',
          to_place_id: 'pl-plant',
          mode: 'sea',
          node_ids: ['material_aluminium'],
          claim_ids: ['c-material-industry'],
          tier: 'probable',
        },
        {
          id: 'rt-cited',
          from_place_id: 'pl-mill',
          to_place_id: 'pl-plant',
          mode: 'sea',
          node_ids: ['material_aluminium'],
          claim_ids: ['c-frame-spec'],
          tier: 'cited',
        },
      ],
      edges: [],
    });
    const { arcs } = buildGlobeData(bundle, NONE);
    expect(arcs).toHaveLength(1);
    expect(arcs[0]).toMatchObject({ id: 'rt-cited', tier: 'cited' });
  });

  it('upgrades a probable route to cited when an edge between the same places is cited', () => {
    const bundle = bundleWith({
      routes: [
        {
          id: 'rt-probable',
          from_place_id: 'pl-plant',
          to_place_id: 'pl-assembly',
          mode: 'unknown',
          node_ids: ['frame'],
          claim_ids: ['c-material-industry'],
          tier: 'probable',
        },
      ],
      edges: [
        {
          id: 'e-frame-bike',
          source: 'frame',
          target: 'bike',
          relationship: 'listed_component',
          claim_ids: ['c-frame-spec'],
        },
      ],
    });
    const { arcs } = buildGlobeData(bundle, NONE);
    expect(arcs).toHaveLength(1);
    expect(arcs[0]).toMatchObject({ id: 'e-frame-bike', tier: 'cited' });
  });

  it('keeps a probable arc when the duplicate is also probable, and merges active flags', () => {
    const bundle = bundleWith({
      routes: [
        {
          id: 'rt-material',
          from_place_id: 'pl-mill',
          to_place_id: 'pl-plant',
          mode: 'sea',
          node_ids: ['material_aluminium'],
          claim_ids: ['c-material-industry'],
          tier: 'probable',
        },
      ],
    });
    const { arcs } = buildGlobeData(bundle, { ...NONE, activeNodeIds: ['frame'] });
    const material = arcs.find((arc) => arc.from.lat === 40.7128);
    expect(material).toMatchObject({ id: 'rt-material', tier: 'probable', active: true });
    expect(arcs).toHaveLength(2);
  });

  it('never returns a zero-length arc', () => {
    const { arcs } = buildGlobeData(testBikeBundle, NONE);
    for (const arc of arcs) {
      expect(arc.from.lat === arc.to.lat && arc.from.lon === arc.to.lon).toBe(false);
    }
  });
});

describe('buildGlobeData: tier of arcs (D2)', () => {
  it('is probable for an edge with no resolvable claims', () => {
    const bundle = bundleWith({
      routes: [],
      edges: [
        {
          id: 'e-unsourced',
          source: 'frame',
          target: 'bike',
          relationship: 'listed_component',
          claim_ids: ['missing'],
        },
      ],
    });
    expect(buildGlobeData(bundle, NONE).arcs[0]?.tier).toBe('probable');
  });

  it('is probable for an edge with any probable claim, cited only when every claim is cited', () => {
    const edgeWith = (claim_ids: string[]) =>
      bundleWith({
        routes: [],
        edges: [{ id: 'e', source: 'frame', target: 'bike', relationship: 'x', claim_ids }],
      });

    expect(
      buildGlobeData(edgeWith(['c-frame-spec', 'c-material-industry']), NONE).arcs[0]?.tier,
    ).toBe('probable');
    expect(buildGlobeData(edgeWith(['c-frame-spec', 'c-bike-assembled']), NONE).arcs[0]?.tier).toBe(
      'cited',
    );
  });
});

describe('buildGlobeData: active flags', () => {
  it('marks points and arcs for an active node and their endpoints', () => {
    const { points, arcs } = buildGlobeData(testBikeBundle, { ...NONE, activeNodeIds: ['bike'] });

    expect(arcs.map((arc) => [arc.id, arc.active])).toEqual([
      ['rt-frame-to-assembly', true],
      ['rt-material-to-plant', false],
    ]);
    // pl-assembly is the bike; pl-plant is the upstream end of the arc into it.
    expect(activeIds(points)).toEqual(['pl-assembly', 'pl-plant']);
  });

  it('marks what an active route names, and its endpoints', () => {
    const { points, arcs } = buildGlobeData(testBikeBundle, {
      ...NONE,
      activeRouteIds: ['rt-material-to-plant'],
    });
    expect(activeIds(arcs)).toEqual(['rt-material-to-plant']);
    expect(activeIds(points)).toEqual(['pl-plant', 'pl-mill']);
  });

  it('marks a place named directly', () => {
    const { points } = buildGlobeData(testBikeBundle, { ...NONE, activePlaceIds: ['pl-mill'] });
    expect(activeIds(points)).toEqual(['pl-mill']);
  });

  it('marks a point active when one of its nodes is active', () => {
    const { points } = buildGlobeData(testBikeBundle, { ...NONE, activeNodeIds: ['test_cycle'] });
    expect(activeIds(points)).toContain('pl-assembly');
  });

  it('has no active items when nothing is selected', () => {
    const { points, arcs } = buildGlobeData(testBikeBundle, NONE);
    expect(activeIds(points)).toEqual([]);
    expect(activeIds(arcs)).toEqual([]);
  });
});

describe('buildGlobeData: focus', () => {
  it('frames the active upstream place, and shows the whole globe when only the shop is active', () => {
    const { focus } = buildGlobeData(testBikeBundle, { ...NONE, activePlaceIds: ['pl-plant'] });
    expect(focus?.lat).toBeCloseTo(22.5431, 6);
    expect(focus?.lon).toBeCloseTo(114.0579, 6);
    expect(
      buildGlobeData(testBikeBundle, { ...NONE, activePlaceIds: ['pl-assembly'] }).focus,
    ).toBeNull();
  });

  it('leaves the purchase place out of a view when it is far from the upstream places', () => {
    // The shop is in San Francisco, the frame plant in Shenzhen: about 100 degrees apart.
    const { focus, points } = buildGlobeData(testBikeBundle, {
      ...NONE,
      activePlaceIds: ['pl-assembly', 'pl-plant'],
    });
    const plant = points.find((point) => point.id === 'pl-plant');
    expect(points.filter((point) => point.active)).toHaveLength(2);
    expect(focus?.lat).toBeCloseTo(plant?.lat ?? 0, 6);
    expect(focus?.lon).toBeCloseTo(plant?.lon ?? 0, 6);
  });

  it('splits places that cannot share one view into a tour, largest cluster first', () => {
    const { tour, focus } = buildGlobeData(testBikeBundle, {
      ...NONE,
      activePlaceIds: ['pl-plant', 'pl-mill'],
    });
    expect(tour).toHaveLength(2);
    expect(focus).toEqual(tour[0]);
  });

  it('shows the possible paths off the limb, with a tag for the nearest one', () => {
    const { arcs, exit } = buildGlobeData(testBikeBundle, {
      ...NONE,
      activePlaceIds: ['pl-mill'],
      possibleFromPlaceIds: ['pl-mill'],
    });
    expect(arcs.some((arc) => arc.kind === 'possible')).toBe(true);
    expect(exit).not.toBeNull();
    expect(exit?.paths[0]?.km ?? 0).toBeGreaterThan(0);
  });

  it('draws no tag when no possible path is drawn', () => {
    expect(
      buildGlobeData(testBikeBundle, { ...NONE, activePlaceIds: ['pl-plant'] }).exit,
    ).toBeNull();
  });

  it('does not frame the globe when nothing is active', () => {
    expect(buildGlobeData(testBikeBundle, NONE).focus).toBeNull();
  });

  it('keeps the default view when the view is switched to default', () => {
    const { focus } = buildGlobeData(testBikeBundle, {
      ...NONE,
      activePlaceIds: ['pl-assembly', 'pl-plant'],
      view: 'default',
    });
    expect(focus).toBeNull();
  });

  it('keeps the whole globe turning with no focus when the view is default', () => {
    const { focus } = buildGlobeData(testBikeBundle, {
      ...NONE,
      activePlaceIds: ['pl-assembly', 'pl-plant'],
      view: 'default',
    });
    expect(focus).toBeNull();
  });

  it('gives the focus a zoom that frames the active places, within the zoom range', () => {
    const { focus } = buildGlobeData(testBikeBundle, {
      ...NONE,
      activePlaceIds: ['pl-assembly', 'pl-plant'],
    });
    expect(focus?.zoom).toBeGreaterThanOrEqual(MIN_ZOOM);
    expect(focus?.zoom).toBeLessThanOrEqual(MAX_ZOOM);
  });

  it('is null when the bundle has no places', () => {
    const bundle = bundleWith({ places: [], routes: [], edges: [] });
    expect(buildGlobeData(bundle, NONE)).toEqual({
      points: [],
      arcs: [],
      focus: null,
      tour: [],
      exit: null,
    });
  });
});

describe('buildGlobeData: arc kinds, context edges and possible paths', () => {
  it('labels bundle lines cited or probable, by their tier', () => {
    const { arcs } = buildGlobeData(testBikeBundle, NONE);
    expect(arcs.length).toBeGreaterThan(0);
    for (const arc of arcs) {
      expect(arc.kind).toBe(arc.tier);
    }
  });

  it('draws no line for a context-only relationship, since it is not a supply link (E3)', () => {
    const withContext = bundleWith({
      edges: testBikeBundle.edges.map((edge) =>
        edge.id === 'e-material-frame' ? { ...edge, relationship: 'made_from_context' } : edge,
      ),
    });
    const { arcs } = buildGlobeData(withContext, NONE);
    expect(arcs.some((arc) => arc.id === 'e-material-frame')).toBe(false);
  });

  it('draws a possible path from each named upstream place to the purchase place', () => {
    const { arcs } = buildGlobeData(testBikeBundle, {
      ...NONE,
      activeNodeIds: ['frame'],
      possibleFromPlaceIds: ['pl-plant', 'pl-mill'],
    });
    // The plant to purchase line is already a bundle line (frame to bike), so it is not repeated.
    const possible = arcs.filter((arc) => arc.kind === 'possible');
    expect(possible.map((arc) => arc.id)).toEqual(['possible:pl-mill']);
    expect(possible[0]?.to).toEqual({ lat: 37.7749, lon: -122.4194 });
    expect(possible[0]?.tier).toBe('probable');
    expect(possible[0]?.active).toBe(true);
    const plantToPurchase = arcs.filter(
      (arc) => arc.from.lat === 22.5431 && arc.to.lat === 37.7749,
    );
    expect(plantToPurchase.map((arc) => arc.kind)).toEqual(['cited']);
  });

  it('never draws a possible path from the purchase place to itself', () => {
    const { arcs } = buildGlobeData(testBikeBundle, {
      ...NONE,
      possibleFromPlaceIds: ['pl-assembly'],
    });
    expect(arcs.some((arc) => arc.kind === 'possible')).toBe(false);
  });

  it('draws no possible paths unless upstream places are named', () => {
    const { arcs } = buildGlobeData(testBikeBundle, NONE);
    expect(arcs.some((arc) => arc.kind === 'possible')).toBe(false);
  });
});

describe('point marks', () => {
  it('flags the purchase place once, and the candidate sites given for the part', () => {
    const { points } = buildGlobeData(testBikeBundle, {
      ...NONE,
      activePlaceIds: ['pl-plant'],
      sitePlaceIds: ['pl-plant'],
    });
    expect(points.filter((point) => point.purchase)).toHaveLength(1);
    expect(points.find((point) => point.id === 'pl-plant')?.site).toBe(true);
    expect(points.filter((point) => point.site).map((point) => point.id)).toEqual(['pl-plant']);
  });
});
