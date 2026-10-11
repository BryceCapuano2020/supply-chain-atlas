import { describe, expect, it } from 'vitest';

import { makeBundle } from '../test/helpers';

import { coverageFor } from './coverage';

function productRecordBundle() {
  const bundle = makeBundle();
  bundle.edges = bundle.edges.map((edge) => ({
    ...edge,
    relationship:
      edge.relationship === 'made_by'
        ? 'makes'
        : edge.relationship === 'made_from'
          ? 'material_for'
          : edge.relationship,
  }));
  bundle.claims = bundle.claims.map((claim) =>
    claim.id === 'c-frame-plant' ? { ...claim, scope: 'published_build' } : claim,
  );
  return bundle;
}

describe('research coverage', () => {
  it('distinguishes an unresearched component from missing evidence in a traced component', () => {
    const bundle = productRecordBundle();
    bundle.hero_node_ids = ['frame'];
    expect(coverageFor(bundle, 'wheelset')).toEqual({
      factory: 'Not researched',
      materials: 'Not researched',
    });
    expect(coverageFor(bundle, 'frame').materials).toBe('General context');
  });
  it('keeps quoted product relationships distinct from general material context', () => {
    expect(coverageFor(productRecordBundle(), 'frame')).toEqual({
      factory: 'Confirmed',
      materials: 'General context',
    });
  });

  it('does not turn a company site or an inference into a confirmed factory', () => {
    const bundle = productRecordBundle();
    bundle.claims = bundle.claims.map((claim) =>
      claim.id === 'c-frame-plant' ? { ...claim, scope: 'company_context' } : claim,
    );
    expect(coverageFor(bundle, 'frame').factory).toBe('Unconfirmed');
    bundle.claims = bundle.claims.map((claim) =>
      claim.id === 'c-frame-plant' ? { ...claim, scope: 'owner_unit', tier: 'probable' } : claim,
    );
    expect(coverageFor(bundle, 'frame').factory).toBe('Unconfirmed');
  });

  it('honors a quoted record about the owner unit', () => {
    const bundle = productRecordBundle();
    bundle.claims = bundle.claims.map((claim) =>
      claim.id === 'c-frame-plant' ? { ...claim, scope: 'owner_unit' } : claim,
    );
    expect(coverageFor(bundle, 'frame').factory).toBe('Confirmed');
  });
});
