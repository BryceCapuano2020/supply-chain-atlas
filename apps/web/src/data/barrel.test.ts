import { describe, expect, it } from 'vitest';

import * as data from './index';

import type { PlaceRole } from './index';

// The data barrel is the public surface the features and the page import. A name is removed only
// with the features that use it, in the same change.
describe('the data barrel', () => {
  it('keeps the formatters, the place helpers and the chain helpers', () => {
    for (const name of [
      'formatDay',
      'formatUtc',
      'formatKm',
      'placeRoles',
      'purchasePlace',
      'chainTree',
      'supplyChainFor',
    ] as const) {
      expect(typeof data[name], `${name} is a function`).toBe('function');
    }
  });

  it('keeps the labels the atlas shows for a tier, a source kind and an unverified capture', () => {
    expect(data.TIER_LABEL.cited).toBe('Cited');
    expect(data.SOURCE_KIND_LABEL.manufacturer_catalog).toBe('Manufacturer catalog');
    expect(data.UNVERIFIED_TAG).toBe('Not checked again');
    expect(data.UNVERIFIED_NOTE).toContain('could not be checked again');
  });

  it('exports the place role type', () => {
    const role: PlaceRole | undefined = undefined;
    expect(role).toBeUndefined();
  });
});
