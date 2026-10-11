import { describe, expect, it } from 'vitest';

import { LEGEND_ITEMS, SCOPE_LABEL, STATUS_LABEL, TIER_LABEL, TIER_NOTE } from './labels';

import type { ClaimScope, ClaimStatus } from '../contract/types';

const STATUSES: ClaimStatus[] = [
  'documented',
  'manufacturer_claim',
  'inferred',
  'anecdotal',
  'owner_reported',
  'unknown',
  'industry_typical',
];

const SCOPES: ClaimScope[] = [
  'published_build',
  'company_context',
  'owner_unit',
  'other_units',
  'industry_context',
];

describe('status and scope labels', () => {
  it.each(STATUSES)('gives the status %s a short human label', (status) => {
    expect(STATUS_LABEL[status]).toMatch(/\S/);
    expect(STATUS_LABEL[status].length).toBeLessThanOrEqual(40);
  });

  it.each(SCOPES)('gives the scope %s a short human label', (scope) => {
    expect(SCOPE_LABEL[scope]).toMatch(/\S/);
    expect(SCOPE_LABEL[scope].length).toBeLessThanOrEqual(40);
  });

  it('keeps every status label distinct', () => {
    expect(new Set(STATUSES.map((status) => STATUS_LABEL[status])).size).toBe(STATUSES.length);
  });

  it('keeps every scope label distinct', () => {
    expect(new Set(SCOPES.map((scope) => SCOPE_LABEL[scope])).size).toBe(SCOPES.length);
  });

  it('names the statuses the brief calls out', () => {
    expect(STATUS_LABEL.manufacturer_claim).toBe("Manufacturer's own claim");
    expect(STATUS_LABEL.industry_typical).toBe('Industry-level data');
    expect(STATUS_LABEL.owner_reported).toBe("Owner's account");
  });

  it('names the scopes the brief calls out', () => {
    expect(SCOPE_LABEL.other_units).toBe('About a different model');
  });

  it('spells out both tiers in words', () => {
    expect(TIER_LABEL).toEqual({ cited: 'Cited', probable: 'Context' });
    expect(TIER_NOTE.cited).toContain('quoted source');
    expect(TIER_NOTE.cited).toContain('scope');
    const context = LEGEND_ITEMS.find((item) => item.kind === 'probable');
    expect(context?.term).toBe('Context');
    expect(context?.meaning).toContain('scope');
  });
});
