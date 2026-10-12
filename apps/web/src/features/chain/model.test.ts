import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';
import { testKettleBundle } from '../../test/fixtures/kettle';
import { makeClaim } from '../../test/helpers';

import { buildChainModel, limitChain, type ChainNode } from './model';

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

  it('keeps the full context model by default and offers a reader model limited to product-linked materials and processes', () => {
    const full = buildChainModel(testKettleBundle, 'heating_element');
    const reader = buildChainModel(testKettleBundle, 'heating_element', { readerContext: true });
    expect(walk(full?.root ?? ({} as ChainNode)).map((node) => node.label)).toContain('Nickel');
    expect(walk(reader?.root ?? ({} as ChainNode)).map((node) => node.label)).not.toContain(
      'Nickel',
    );
    // The product record describes a winding step, but the material composition edge itself is only
    // supported by industry context. Keep the direct process statement and omit that upstream claim.
    expect(reader?.root.children).toEqual([]);
    expect(reader?.root.steps.map((step) => step.title)).toEqual(['Wind the coil']);
  });

  it('omits a process when its supporting claims mix a product record with company context', () => {
    const companyClaim = makeClaim({
      id: 'company-process-context',
      subject_id: 'heating_element',
      scope: 'company_context',
    });
    const bundle = {
      ...testKettleBundle,
      claims: [...testKettleBundle.claims, companyClaim],
      processes: testKettleBundle.processes.map((step) =>
        step.id === 'ps-coil' ? { ...step, claim_ids: [...step.claim_ids, companyClaim.id] } : step,
      ),
    };
    expect(buildChainModel(bundle, 'heating_element')?.root.steps).toHaveLength(1);
    expect(buildChainModel(bundle, 'heating_element', { readerContext: true })?.root.steps).toEqual(
      [],
    );
  });

  it('keeps an owner-unit process when all of its claims apply to that unit', () => {
    const ownerClaim = makeClaim({
      id: 'owner-process-record',
      subject_id: 'heating_element',
      predicate: 'process_step',
      scope: 'owner_unit',
    });
    const bundle = {
      ...testKettleBundle,
      claims: [...testKettleBundle.claims, ownerClaim],
      processes: testKettleBundle.processes.map((step) =>
        step.id === 'ps-coil' ? { ...step, claim_ids: [...step.claim_ids, ownerClaim.id] } : step,
      ),
    };
    expect(
      buildChainModel(bundle, 'heating_element', { readerContext: true })?.root.steps,
    ).toHaveLength(1);
  });

  it('uses the direct link as the reader plate tier and evidence, excluding general node context', () => {
    const bundle = {
      ...testKettleBundle,
      edges: testKettleBundle.edges.map((edge) =>
        edge.id === 'nichrome-into-element' ? { ...edge, claim_ids: ['element-listed'] } : edge,
      ),
    };
    const full = buildChainModel(bundle, 'heating_element');
    const reader = buildChainModel(bundle, 'heating_element', { readerContext: true });
    const fullNichrome = walk(full?.root ?? ({} as ChainNode)).find(
      (node) => node.id === 'nichrome',
    );
    const readerNichrome = walk(reader?.root ?? ({} as ChainNode)).find(
      (node) => node.id === 'nichrome',
    );
    expect(fullNichrome?.tier).toBe('probable');
    expect(fullNichrome?.claimIds).toContain('nichrome-industry');
    expect(readerNichrome?.tier).toBe('cited');
    expect(readerNichrome?.claimIds).toEqual(['element-listed']);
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

describe('limitChain', () => {
  it('keeps the part and its materials and the first material inputs when cut to depth 2, and draws no steps', () => {
    const model = buildChainModel(testBikeBundle, 'frame');
    expect(model).not.toBeNull();
    if (model === null) {
      return;
    }
    const cut = limitChain(model, 2, false);
    const levels = (node: ChainNode, depth: number): number =>
      node.children.length === 0
        ? depth
        : Math.max(...node.children.map((child) => levels(child, depth + 1)));
    expect(levels(cut.root, 0)).toBeLessThanOrEqual(2);
    expect(walk(cut.root).every((node) => node.steps.length === 0)).toBe(true);
  });

  it('says how many materials lie beneath a cut level, as "more", and leaves a level with children none', () => {
    const model = buildChainModel(testBikeBundle, 'frame');
    if (model === null) {
      throw new Error('the fixture has a chain for the frame');
    }
    const cut = limitChain(model, 0, true);
    expect(cut.root.children).toEqual([]);
    expect(cut.root.more).toBe(model.root.more + walk(model.root).length - 1);
  });

  it('draws the steps when they are kept, and changes nothing when the depth is not reached', () => {
    const model = buildChainModel(testBikeBundle, 'frame');
    if (model === null) {
      throw new Error('the fixture has a chain for the frame');
    }
    const kept = limitChain(model, Infinity, true);
    expect(kept).toEqual(model);
  });
});
