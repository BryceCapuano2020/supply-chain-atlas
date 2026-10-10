import { describe, expect, it } from 'vitest';

import { testBikeEntry, testKettleEntry } from '../test/fixtures/catalog';

import { fieldNote, numberPlate, publishedEntries, revisedOf, summaryOf } from './model';

describe('catalog model', () => {
  it('lists numbered entries in catalog-number order, then any without a number', () => {
    const unnumbered = { ...testKettleEntry, id: 'legacy', number: undefined };
    const ordered = publishedEntries([unnumbered, testKettleEntry, testBikeEntry]);
    expect(ordered.map((entry) => entry.id)).toEqual(['test-kettle', 'test-bike', 'legacy']);
  });

  it('prints the number and the field-note label, and none for an entry without a number', () => {
    expect(numberPlate(testBikeEntry)).toBe('099');
    expect(numberPlate(testKettleEntry)).toBe('098');
    expect(fieldNote(testBikeEntry)).toBe('Field note 099');
    const legacy = { ...testBikeEntry, number: undefined };
    expect(numberPlate(legacy)).toBeNull();
    expect(fieldNote(legacy)).toBeNull();
  });

  it('falls back to the subtitle and the research date for an entry from schema 2.0', () => {
    const legacy = {
      ...testBikeEntry,
      schema_version: '2.0' as const,
      summary: undefined,
      revised_at: undefined,
    };
    expect(summaryOf(legacy)).toBe(testBikeEntry.subtitle);
    expect(revisedOf(legacy)).toBe(testBikeEntry.researched_at);
    expect(summaryOf(testBikeEntry)).toBe(testBikeEntry.summary);
  });
});
