import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';
import { testKettleBundle } from '../test/fixtures/kettle';

import { statementCounts, statementGroups } from './statements';

describe('statementGroups', () => {
  it('splits the claims of the test bike into statements about the object and context ones', () => {
    const groups = statementGroups(testBikeBundle);
    expect(groups.object.length + groups.context.length).toBe(testBikeBundle.claims.length);
    for (const claim of groups.object) {
      expect(claim.scope).not.toBe('company_context');
    }
  });

  it('keeps every claim in exactly one group', () => {
    const groups = statementGroups(testKettleBundle);
    const ids = [...groups.object, ...groups.context].map((claim) => claim.id).sort();
    expect(ids).toEqual(testKettleBundle.claims.map((claim) => claim.id).sort());
  });

  it('counts company-context claims as context, whatever their tier', () => {
    const counts = statementCounts(testKettleBundle);
    const companyContext = testKettleBundle.claims.filter(
      (claim) => claim.scope === 'company_context',
    );
    expect(counts.context.cited).toBeGreaterThanOrEqual(companyContext.length);
  });

  it('moves a claim that only a context edge names out of the object', () => {
    const bundle = structuredClone(testKettleBundle);
    bundle.edges.push({
      id: 'listing-context',
      source: 'body',
      target: 'kettle',
      relationship: 'listed_context',
      claim_ids: ['body-listed'],
    });
    const object = statementGroups(bundle).object.map((claim) => claim.id);
    expect(object).toContain('body-listed');
  });
});
