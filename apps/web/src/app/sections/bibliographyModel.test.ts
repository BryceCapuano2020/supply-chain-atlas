import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';
import { makeBundle, makeClaim } from '../../test/helpers';

import { bibliography, BIBLIOGRAPHY_PREVIEW_COUNT, SOURCE_KIND_ORDER } from './bibliographyModel';

import type { Source } from '../../contract/types';

function source(
  id: string,
  kind: Source['kind'],
  title: string,
  url: string | null = null,
): Source {
  return {
    id,
    title,
    publisher: `${title} publisher`,
    url: url ?? `https://example.test/${id}`,
    kind,
    retrieved_at: '2026-01-15T09:00:00Z',
  };
}

describe('bibliography', () => {
  it('groups the fixture sources by kind, in the fixed kind order, with the existing labels', () => {
    const groups = bibliography(testBikeBundle);
    expect(groups.map((group) => group.kind)).toEqual(['manufacturer', 'industry_data']);
    expect(groups.map((group) => group.label)).toEqual(['Manufacturer', 'Industry data']);
    expect(SOURCE_KIND_ORDER.indexOf('manufacturer')).toBeLessThan(
      SOURCE_KIND_ORDER.indexOf('industry_data'),
    );
  });

  it('counts the statements that cite each source, once per statement', () => {
    const groups = bibliography(testBikeBundle);
    const brand = groups
      .flatMap((group) => group.entries)
      .find((entry) => entry.source.id === 'src-brand');
    expect(brand?.statements).toBe(
      testBikeBundle.claims.filter((claim) =>
        claim.citations.some((citation) => citation.source_id === 'src-brand'),
      ).length,
    );
    expect(brand?.claimIds).toEqual(
      testBikeBundle.claims
        .filter((claim) => claim.citations.some((citation) => citation.source_id === 'src-brand'))
        .map((claim) => claim.id),
    );
  });

  it('sorts each group by citations, most first, then by title', () => {
    const bundle = makeBundle({
      sources: [
        source('s-a', 'retailer', 'Alpha'),
        source('s-b', 'retailer', 'Beta'),
        source('s-c', 'retailer', 'Aardvark'),
      ],
      snapshots: [],
      claims: [
        makeClaim({
          id: 'k1',
          citations: [{ source_id: 's-b', snapshot_id: 'x', locator: 'l', quote: 'quoted' }],
        }),
      ],
    });
    const [group] = bibliography(bundle).filter((item) => item.kind === 'retailer');
    expect(group?.entries.map((entry) => entry.source.id)).toEqual(['s-b', 's-c', 's-a']);
    expect(group?.entries.map((entry) => entry.statements)).toEqual([1, 0, 0]);
  });

  it('marks a source as not re-verified when one of its captures could not be re-read', () => {
    const bundle = makeBundle({
      snapshots: testBikeBundle.snapshots.map((snapshot) =>
        snapshot.source_id === 'src-industry'
          ? { ...snapshot, capture_method: 'web_extraction_unverified' }
          : snapshot,
      ),
    });
    const entries = bibliography(bundle).flatMap((group) => group.entries);
    expect(entries.find((entry) => entry.source.id === 'src-industry')?.unverified).toBe(true);
    expect(entries.find((entry) => entry.source.id === 'src-brand')?.unverified).toBe(false);
  });

  it('keeps a source no statement cites, with a count of zero', () => {
    const bundle = makeBundle({
      sources: [...testBikeBundle.sources, source('s-orphan', 'government', 'Orphan record')],
    });
    const government = bibliography(bundle).find((group) => group.kind === 'government');
    expect(government?.entries).toHaveLength(1);
    expect(government?.entries[0]?.statements).toBe(0);
  });

  it('holds a source with no public link as an entry with a null url', () => {
    const bundle = makeBundle({
      sources: [
        ...testBikeBundle.sources,
        { ...source('s-owner', 'owner_statement', 'Owner note'), url: null },
      ],
    });
    const owner = bibliography(bundle)
      .flatMap((group) => group.entries)
      .find((entry) => entry.source.id === 's-owner');
    expect(owner?.source.url).toBeNull();
  });

  it('exposes the preview count the page shows before "Show all"', () => {
    expect(BIBLIOGRAPHY_PREVIEW_COUNT).toBe(5);
  });
});

describe('source names that collide', () => {
  it('shows the publisher with the title when two sources share a title, and the title alone otherwise', () => {
    const source = (id: string, title: string, publisher: string): Source => ({
      id,
      title,
      publisher,
      url: `https://example.test/${id}`,
      kind: 'manufacturer',
      retrieved_at: '2026-01-15T09:00:00Z',
    });
    const bundle = makeBundle({
      sources: [
        source('x-a', 'RS7', 'XDS'),
        source('x-b', 'RS7', 'Sports Basement'),
        source('x-c', 'Unique title', 'Other Co'),
      ],
    });
    const titles = bibliography(bundle).flatMap((group) =>
      group.entries.map((entry) => entry.title),
    );
    expect(titles.sort()).toEqual(['Sports Basement: RS7', 'Unique title', 'XDS: RS7'].sort());
  });
});
