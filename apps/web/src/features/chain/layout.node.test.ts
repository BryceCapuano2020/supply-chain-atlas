import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { parseBundle } from '../../contract/schema';
import { testKettleBundle } from '../../test/fixtures/kettle';

import { layoutChain, type ChainLayout } from './layout';
import { expectChainInvariants } from './layoutChecks';
import { buildChainModel } from './model';

import type { Bundle } from '../../contract/types';

/*
 * The four traced parts of the shipped X-LAB RS7 bundle, laid out at the plate sizes the stage gives
 * them: 1440 by 900 (the chain plate is about 574 by 392 px after its padding), 1920 by 1080, 1280 by
 * 720, and a phone. Checked against the bundle, not against the journey's own lists.
 */
const bundlePath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../../data/products/xlab-rs7/bundle.json',
);
const bundle: Bundle = parseBundle(JSON.parse(readFileSync(bundlePath, 'utf8')) as unknown);
const PARTS = ['frame', 'rear_derailleur', 'wheelset', 'tires'] as const;
const PLATES = {
  laptop: { width: 574, height: 392 },
  large: { width: 760, height: 560 },
  short: { width: 574, height: 240 },
  phone: { width: 358, height: 3000 },
} as const;

function layoutOf(
  nodeId: string,
  box: { width: number; height: number },
  source: Bundle = bundle,
): ChainLayout {
  const model = buildChainModel(source, nodeId);
  if (model === null) {
    throw new Error(`no chain for ${nodeId}`);
  }
  return layoutChain(model, box);
}

describe('the chain of the shipped bundle', () => {
  for (const [name, box] of Object.entries(PLATES)) {
    for (const nodeId of PARTS) {
      it(`lays out ${nodeId} on a ${name} plate with its invariants and no collapsed box`, () => {
        const layout = layoutOf(nodeId, box);
        expectChainInvariants(layout);
        expect(layout.boxes.filter((item) => item.kind === 'more')).toEqual([]);
        expect(layout.hidden).toBe(0);
      });
    }
  }

  it('draws the frame chain down to its last material, with its steps on rails', () => {
    const layout = layoutOf('frame', PLATES.laptop);
    const names = layout.boxes.map((box) => box.label);
    expect(names).toEqual(
      expect.arrayContaining(['Frame', 'Carbon fiber', 'PAN precursor fiber', 'Acrylonitrile']),
    );
    expect(layout.chips.length).toBeGreaterThanOrEqual(6);
    expect(layout.labels.map((label) => label.lines.join(' '))).toEqual(
      expect.arrayContaining(['THE PART', 'MATERIALS']),
    );
  });

  it('fills the plate height on the laptop plate: no part needs more rows than the plate holds', () => {
    for (const nodeId of PARTS) {
      const layout = layoutOf(nodeId, PLATES.laptop);
      expect(layout.height).toBeLessThanOrEqual(PLATES.laptop.height);
      expect(layout.height).toBeGreaterThanOrEqual(PLATES.laptop.height - 0.01);
    }
  });

  it('keeps every chip inside its plate width on the phone', () => {
    for (const nodeId of PARTS) {
      const layout = layoutOf(nodeId, PLATES.phone);
      expect(layout.narrow).toBe(true);
      for (const chip of layout.chips) {
        expect(chip.x + chip.width).toBeLessThanOrEqual(PLATES.phone.width);
      }
    }
  });
});

describe('the kettle fixture', () => {
  it('lays out its heating element chain with no collapsed box, on the laptop plate', () => {
    const layout = layoutOf('heating_element', PLATES.laptop, testKettleBundle);
    expectChainInvariants(layout);
    expect(layout.boxes.filter((box) => box.kind === 'more')).toEqual([]);
    expect(layout.boxes.map((box) => box.label)).toEqual(
      expect.arrayContaining(['Heating element', 'Nichrome', 'Nickel']),
    );
  });
});
