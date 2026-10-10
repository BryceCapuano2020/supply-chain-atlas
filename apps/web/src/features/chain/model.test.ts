import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';
import { testKettleBundle } from '../../test/fixtures/kettle';

import { buildChainModel, type ChainNode } from './model';

function walk(node: ChainNode): ChainNode[] {
  return [node, ...node.children.flatMap(walk)];
}

describe('buildChainModel', () => {
  it('is null for a node the bundle does not hold', () => {
    expect(buildChainModel(testBikeBundle, 'nope')).toBeNull();
  });

  it('puts the part at the root, its materials below it, and each material its own inputs', () => {
    const model = buildChainModel(testKettleBundle, 'heating_element');
    expect(model?.root).toMatchObject({ label: 'Heating element' });
    const materials = model?.root.children ?? [];
    expect(materials.map((node) => node.label)).toEqual(['Nichrome']);
    expect(materials[0]?.children.map((node) => node.label)).toEqual(['Nickel']);
  });

  it('draws no maker and no company site: the chain is materials only', () => {
    const model = buildChainModel(testKettleBundle, 'heating_element');
    const labels = walk(model?.root ?? ({} as ChainNode)).map((node) => node.label);
    expect(labels).not.toContain('Test Element Works plant');
    expect(labels).not.toContain('Test Element Works');
  });

  it('gives each manufacturing step its order, its full and short title, its tier and its claims', () => {
    const model = buildChainModel(testBikeBundle, 'frame');
    const steps = model?.root.steps ?? [];
    expect(steps.map((step) => step.order)).toEqual([1]);
    expect(steps[0]).toMatchObject({ title: 'Frame welding', short: 'Frame welding' });
    expect(['cited', 'probable']).toContain(steps[0]?.tier);
    expect(steps[0]?.claimIds.length).toBeGreaterThan(0);
  });

  it('puts a step claim in the plate that owns the step, so its evidence opens from the plate', () => {
    const model = buildChainModel(testBikeBundle, 'frame');
    const step = model?.root.steps[0];
    for (const id of step?.claimIds ?? []) {
      expect(model?.root.claimIds).toContain(id);
    }
  });

  it('marks no material as a world-production note when the bundle has no industry place', () => {
    const model = buildChainModel(testKettleBundle, 'heating_element');
    expect(walk(model?.root ?? ({} as ChainNode)).some((node) => node.worldNote)).toBe(false);
  });

  it('gives a node the tier of its own claims and its link: probable if any is probable', () => {
    const model = buildChainModel(testKettleBundle, 'heating_element');
    const nickel = walk(model?.root ?? ({} as ChainNode)).find((node) => node.label === 'Nickel');
    expect(nickel?.tier).toBe('probable');
  });

  it("names the one publisher that describes a plate's steps, from the steps' own citations", () => {
    const model = buildChainModel(testBikeBundle, 'frame');
    const stepClaims = testBikeBundle.processes
      .filter((step) => step.node_id === 'frame')
      .flatMap((step) => step.claim_ids);
    const publishers = new Set(
      stepClaims.flatMap((id) =>
        (testBikeBundle.claims.find((claim) => claim.id === id)?.citations ?? []).map(
          (citation) =>
            testBikeBundle.sources.find((source) => source.id === citation.source_id)?.publisher,
        ),
      ),
    );
    expect(publishers.size).toBeGreaterThan(0);
    expect(model?.root.stepsBy).toBe(publishers.size === 1 ? [...publishers][0] : null);
  });

  it('gives a plate with no steps no description of whose they are', () => {
    const model = buildChainModel(testKettleBundle, 'heating_element');
    expect(
      walk(model?.root ?? ({} as ChainNode)).find((node) => node.steps.length === 0)?.stepsBy ??
        null,
    ).toBeNull();
  });
});
