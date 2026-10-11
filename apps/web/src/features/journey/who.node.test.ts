import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { BRAND_RELATIONSHIP, indexBundle } from '../../data';
import { testBikeBundle } from '../../test/fixtures/bundle';
import { testKettleBundle } from '../../test/fixtures/kettle';

import { buildJourney } from './buildJourney';
import { unknownPlateFor } from './figure';

import type { Bundle } from '../../contract/types';

const HERE = dirname(fileURLToPath(import.meta.url));

const realBundle = JSON.parse(
  readFileSync(resolve(HERE, '../../../../../data/products/xlab-rs7/bundle.json'), 'utf8'),
) as Bundle;

/** A bundle in which a brand is named on the listing of the wheelset, and no source names a maker for it. */
function withBrandOnWheelset(bundle: Bundle): Bundle {
  const wheelset = bundle.nodes.find((node) => node.id === 'wheelset');
  return {
    ...bundle,
    nodes: [
      ...bundle.nodes,
      {
        id: 'test-brand',
        label: 'Test Brand Co.',
        kind: 'actor',
        category: 'brand',
        chain_tier: null,
        claim_ids: [],
      },
    ],
    edges: [
      ...bundle.edges,
      {
        id: 'brand-on-wheelset',
        source: 'test-brand',
        target: 'wheelset',
        relationship: BRAND_RELATIONSHIP,
        claim_ids: wheelset?.claim_ids.slice(0, 1) ?? [],
      },
    ],
  };
}

/**
 * The same bundle with one part's maker replaced by a brand on its listing: the `makes` links into the part are
 * removed, and the brand has a `brand_context` link instead.
 */
function brandForMaker(bundle: Bundle, nodeId: string): Bundle {
  const listing = bundle.edges.find((edge) => edge.target === nodeId)?.claim_ids.slice(0, 1) ?? [];
  return {
    ...bundle,
    nodes: [
      ...bundle.nodes,
      {
        id: 'test-brand',
        label: 'Test Brand Co.',
        kind: 'actor',
        category: 'brand',
        chain_tier: null,
        claim_ids: [],
      },
    ],
    edges: [
      ...bundle.edges.filter((edge) => !(edge.target === nodeId && edge.relationship === 'makes')),
      {
        id: `brand-on-${nodeId}`,
        source: 'test-brand',
        target: nodeId,
        relationship: BRAND_RELATIONSHIP,
        claim_ids: listing,
      },
    ],
  };
}

/** The first word of a company's label, as a sentence names it: "XDS" for "XDS (Xidesheng)". */
function shortName(label: string): string {
  return label.split(/[\s(]/)[0] ?? label;
}

/** Each traced part's "who makes it" plate, with the companies linked to the part by any edge. */
function whoStepsOf(bundle: Bundle) {
  const index = indexBundle(bundle);
  const steps = buildJourney(bundle);
  return bundle.hero_node_ids.map((nodeId) => {
    const linked = bundle.edges
      .filter((edge) => edge.source === nodeId || edge.target === nodeId)
      .map((edge) => (edge.source === nodeId ? edge.target : edge.source))
      .flatMap((id) => {
        const node = index.nodes.get(id);
        return node?.kind === 'actor' ? [node] : [];
      });
    return {
      nodeId,
      caption: (steps.find((item) => item.id === `part-${nodeId}`)?.body ?? []).join(' '),
      plate: unknownPlateFor(bundle, { kind: 'part', nodeId }).statement,
      linked,
    };
  });
}

describe.each([
  ['the real study', realBundle],
  ['the test bike fixture', testBikeBundle],
  ['the test kettle fixture', testKettleBundle],
  ['the test bike with a brand on its wheelset', withBrandOnWheelset(testBikeBundle)],
  ['the test kettle with a brand for its body', brandForMaker(testKettleBundle, 'body')],
])('the "who makes it" plates of %s', (_name, bundle) => {
  it('never says no source names a maker while the caption names a company linked to the part', () => {
    const offenders = whoStepsOf(bundle)
      .filter(
        ({ plate, caption, linked }) =>
          plate.startsWith('No source names') &&
          linked.some((node) => caption.includes(shortName(node.label))),
      )
      .map(({ nodeId, plate }) => `${nodeId}: ${plate}`);
    expect(offenders).toEqual([]);
  });
});

describe('the "who makes it" plates of the real study, as the reader sees them', () => {
  const plates = Object.fromEntries(
    whoStepsOf(realBundle).map((item) => [item.nodeId, item.plate]),
  );

  it('names XDS while stating that the factory for the frame is unconfirmed', () => {
    expect(plates.frame).toContain('The listing names XDS (Xidesheng).');
    expect(plates.frame).toContain('The maker and factory for this part are unconfirmed.');
    expect(plates.frame).not.toContain('named as a maker');
  });

  it('names Branta from the wheelset listing while leaving its maker and factory unconfirmed', () => {
    expect(plates.wheelset).toContain('The listing names Branta.');
    expect(plates.wheelset).toContain('The maker and factory for this part are unconfirmed.');
    expect(plates.wheelset).not.toContain('named as a maker');
  });

  it('names the tire brand Branta from the listing and leaves its manufacturer unconfirmed', () => {
    expect(plates.tires).toBe('Branta is named on the listing. Manufacturer is unconfirmed.');
  });
});

describe('the material caption for the real study', () => {
  it('keeps car-tire context separate from the bicycle tire specification', () => {
    const step = buildJourney(realBundle).find(
      (item) => item.kind === 'materials' && item.nodeId === 'tires',
    );
    const caption = step?.body.join(' ') ?? '';
    expect(caption).toContain('The reviewed sources do not specify what tires are made from.');
    expect(caption).toContain('Car-tire industry sources describe');
    expect(caption).not.toContain('The published build specifies');
  });
});

describe('the brand case, on a part whose listing names a brand and no maker', () => {
  const bundle = withBrandOnWheelset(testBikeBundle);

  it('names the brand as a brand, with the manufacturer and material unconfirmed', () => {
    expect(unknownPlateFor(bundle, { kind: 'part', nodeId: 'wheelset' }).statement).toBe(
      'Test Brand Co. is named on the listing. Manufacturer and material are unconfirmed.',
    );
  });

  it('says so for a part of the kettle whose maker is a brand on the listing', () => {
    expect(
      unknownPlateFor(brandForMaker(testKettleBundle, 'body'), { kind: 'part', nodeId: 'body' })
        .statement,
    ).toBe('Test Brand Co. is named on the listing. Manufacturer is unconfirmed.');
  });

  it('keeps the boundary for a part that names no company at all', () => {
    expect(unknownPlateFor(testBikeBundle, { kind: 'part', nodeId: 'wheelset' }).statement).toBe(
      'Maker and material are unconfirmed in the reviewed sources.',
    );
  });
});
