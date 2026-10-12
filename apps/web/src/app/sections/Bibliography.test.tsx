import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';
import { testKettleBundle } from '../../test/fixtures/kettle';
import { makeBundle, makeClaim } from '../../test/helpers';

import { Bibliography } from './Bibliography';

import type { Bundle, Source } from '../../contract/types';

function renderBibliography(bundle: Bundle) {
  const onOpenEvidence = vi.fn<(claimIds: string[], title: string) => void>();
  render(<Bibliography bundle={bundle} onOpenEvidence={onOpenEvidence} />);
  fireEvent.click(screen.getByText('Sources', { selector: 'h2' }));
  return { onOpenEvidence };
}

function retailer(index: number): Source {
  return {
    id: `shop-${index}`,
    title: `Shop page ${index}`,
    publisher: `Shop ${index}`,
    url: `https://example.test/shop/${index}`,
    kind: 'retailer',
    retrieved_at: '2026-01-15T09:00:00Z',
  };
}

describe('Bibliography', () => {
  it('is a region with a heading, and groups every source by its kind label', () => {
    renderBibliography(testBikeBundle);
    expect(screen.getByRole('region', { name: 'Sources' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Product specifications' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'General research' })).toBeInTheDocument();
  });

  it('links each title to its page in a new tab, with a hidden notice', () => {
    renderBibliography(testBikeBundle);
    const link = screen.getByRole('link', { name: /Test Bike product page/ });
    expect(link).toHaveAttribute('href', 'https://example.test/test-bike');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noreferrer noopener');
    expect(within(link).getByText('(opens in a new tab)')).toBeInTheDocument();
  });

  it('shows a source with no public link as plain text', () => {
    const bundle = makeBundle({
      sources: [
        ...testBikeBundle.sources,
        { ...retailer(9), id: 'owner', kind: 'owner_statement', url: null, title: 'Owner note' },
      ],
      claims: [
        ...testBikeBundle.claims,
        makeClaim({
          id: 'owner-citation',
          citations: [
            {
              source_id: 'owner',
              snapshot_id: 'owner-snapshot',
              locator: 'note',
              quote: 'owner note',
            },
          ],
        }),
      ],
    });
    renderBibliography(bundle);
    expect(screen.getByText('Owner note')).toBeInTheDocument();
    expect(screen.getByText('No public link')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Owner note/ })).not.toBeInTheDocument();
  });

  it('opens the statements that cite a source, from its count', () => {
    const { onOpenEvidence } = renderBibliography(testBikeBundle);
    const brand = testBikeBundle.sources.find((source) => source.id === 'src-brand');
    const count = testBikeBundle.claims.filter((claim) =>
      claim.citations.some((citation) => citation.source_id === 'src-brand'),
    ).length;
    fireEvent.click(
      screen.getByRole('button', { name: `${count} statements citing ${brand?.title}` }),
    );
    expect(onOpenEvidence).toHaveBeenCalledWith(expect.any(Array), brand?.title);
  });

  it('shows the top five of a kind, and the rest behind "Show all"', () => {
    const retailerSources = Array.from({ length: 6 }, (_, i) => retailer(i));
    const bundle = makeBundle({
      sources: [...testBikeBundle.sources, ...retailerSources],
      claims: [
        ...testBikeBundle.claims,
        ...retailerSources.map((source) =>
          makeClaim({
            id: `claim-${source.id}`,
            citations: [
              {
                source_id: source.id,
                snapshot_id: `snap-${source.id}`,
                locator: 'page',
                quote: 'listing',
              },
            ],
          }),
        ),
      ],
    });
    renderBibliography(bundle);
    const group = screen.getByRole('region', { name: 'Product specifications' });
    expect(within(group).getAllByRole('listitem')).toHaveLength(5);
    const toggle = within(group).getByRole('button', { name: 'Show all 7 sources' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(within(group).getAllByRole('listitem')).toHaveLength(7);
    expect(within(group).getByRole('button', { name: 'Show fewer' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('marks a source whose capture could not be re-read, in words', () => {
    const bundle = makeBundle({
      snapshots: testBikeBundle.snapshots.map((snapshot) =>
        snapshot.source_id === 'src-industry'
          ? { ...snapshot, capture_method: 'web_extraction_unverified' }
          : snapshot,
      ),
    });
    renderBibliography(bundle);
    expect(screen.getByText('Not checked again')).toBeInTheDocument();
  });

  it('reads the kettle fixture: its own sources, grouped the same way', () => {
    renderBibliography(testKettleBundle);
    expect(screen.getByRole('heading', { level: 2, name: 'Sources' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 3 }).length).toBeGreaterThan(0);
  });
});
