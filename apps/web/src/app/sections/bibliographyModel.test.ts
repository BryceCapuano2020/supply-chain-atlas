import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';
import { makeBundle, makeClaim } from '../../test/helpers';

import { bibliography, BIBLIOGRAPHY_PREVIEW_COUNT, SOURCE_ROLE_ORDER } from './bibliographyModel';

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
  it('groups cited fixture sources by role in a concise fixed order', () => {
    const groups = bibliography(testBikeBundle);
    expect(groups.map((group) => group.role)).toEqual(['product_specs', 'general_research']);
    expect(groups.map((group) => group.label)).toEqual([
      'Product specifications',
      'General research',
    ]);
    expect(SOURCE_ROLE_ORDER.indexOf('product_specs')).toBeLessThan(
      SOURCE_ROLE_ORDER.indexOf('general_research'),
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

  it('groups sources by the scopes of what they support, regardless of source kind', () => {
    const bundle = makeBundle({
      sources: [
        source('company', 'reportage', 'Company coverage'),
        source('listing', 'reportage', 'Build listing'),
      ],
      claims: [
        makeClaim({
          id: 'company-context',
          scope: 'company_context',
          citations: [{ source_id: 'company', snapshot_id: 'x', locator: 'p', quote: 'quoted' }],
        }),
        makeClaim({
          id: 'mixed-scope',
          scope: 'published_build',
          citations: [{ source_id: 'listing', snapshot_id: 'x', locator: 'p', quote: 'quoted' }],
        }),
        makeClaim({
          id: 'mixed-context',
          scope: 'company_context',
          citations: [{ source_id: 'listing', snapshot_id: 'x', locator: 'p', quote: 'quoted' }],
        }),
      ],
    });
    expect(
      bibliography(bundle).map((group) => [
        group.role,
        group.entries.map((entry) => entry.source.id),
      ]),
    ).toEqual([
      ['product_specs', ['listing']],
      ['company_records', ['company']],
    ]);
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
        makeClaim({
          id: 'k2',
          citations: [{ source_id: 's-b', snapshot_id: 'x', locator: 'l', quote: 'quoted' }],
        }),
        makeClaim({
          id: 'k3',
          citations: [{ source_id: 's-a', snapshot_id: 'x', locator: 'l', quote: 'quoted' }],
        }),
      ],
    });
    const [group] = bibliography(bundle).filter((item) => item.role === 'product_specs');
    expect(group?.entries.map((entry) => entry.source.id)).toEqual(['s-b', 's-a']);
    expect(group?.entries.map((entry) => entry.statements)).toEqual([2, 1]);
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

  it('omits a source that no statement cites', () => {
    const bundle = makeBundle({
      sources: [...testBikeBundle.sources, source('s-orphan', 'government', 'Orphan record')],
    });
    const ids = bibliography(bundle).flatMap((group) =>
      group.entries.map((entry) => entry.source.id),
    );
    expect(ids).not.toContain('s-orphan');
  });

  it('holds a source with no public link as an entry with a null url', () => {
    const ownerClaim = makeClaim({
      id: 'owner-citation',
      citations: [
        { source_id: 's-owner', snapshot_id: 'snap-owner', locator: 'note', quote: 'owner note' },
      ],
    });
    const bundle = makeBundle({
      sources: [
        ...testBikeBundle.sources,
        { ...source('s-owner', 'owner_statement', 'Owner note'), url: null },
      ],
      claims: [...testBikeBundle.claims, ownerClaim],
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
      claims: ['x-a', 'x-b', 'x-c'].map((sourceId) =>
        makeClaim({
          id: `claim-${sourceId}`,
          citations: [
            {
              source_id: sourceId,
              snapshot_id: `snap-${sourceId}`,
              locator: 'page',
              quote: 'value',
            },
          ],
        }),
      ),
    });
    const titles = bibliography(bundle).flatMap((group) =>
      group.entries.map((entry) => entry.title),
    );
    expect(titles.sort()).toEqual(['Sports Basement: RS7', 'Unique title', 'XDS: RS7'].sort());
  });
});
