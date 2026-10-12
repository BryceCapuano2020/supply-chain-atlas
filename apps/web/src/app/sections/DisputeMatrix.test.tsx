import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';
import { makeBundle, makeClaim, must } from '../../test/helpers';

import { DisputeMatrixSection, propertyLabel } from './DisputeMatrix';
import { disputeMatrix } from './disputes';

import type { Bundle, Source } from '../../contract/types';

const SHOP: Source = {
  id: 'src-shop',
  title: 'Shop listing',
  publisher: 'Test Shop (listing page)',
  url: 'https://example.test/shop',
  kind: 'retailer',
  retrieved_at: '2026-01-15T09:00:00Z',
};

const OTHER: Source = {
  id: 'src-other',
  title: 'Trade note',
  publisher: 'Test Trade Desk',
  url: 'https://example.test/trade',
  kind: 'reportage',
  retrieved_at: '2026-01-15T09:00:00Z',
};

/** The fixture with one dispute on the frame between the brand and a shop, and one on the wheelset. */
function disputedBundle(): Bundle {
  const brand = (id: string, value: string, conflicts: string[]) =>
    makeClaim({ id, subject_id: 'frame', predicate: 'material', value, conflicts_with: conflicts });
  return makeBundle({
    sources: [...testBikeBundle.sources, SHOP, OTHER],
    claims: [
      ...testBikeBundle.claims,
      brand('frame-a', '6061 aluminium', ['frame-b']),
      makeClaim({
        id: 'frame-b',
        subject_id: 'frame',
        predicate: 'material',
        value: 'Carbon',
        conflicts_with: ['frame-a'],
        citations: [
          { source_id: 'src-shop', snapshot_id: 'snap-shop', locator: 'row', quote: 'quoted text' },
        ],
      }),
      makeClaim({
        id: 'rim-a',
        subject_id: 'wheelset',
        predicate: 'rim_material',
        value: 'Alloy',
        conflicts_with: ['rim-b'],
        citations: [
          {
            source_id: 'src-other',
            snapshot_id: 'snap-other',
            locator: 'row',
            quote: 'quoted text',
          },
        ],
      }),
      makeClaim({
        id: 'rim-b',
        subject_id: 'wheelset',
        predicate: 'rim_material',
        value: 'Carbon',
        conflicts_with: ['rim-a'],
        citations: [
          { source_id: 'src-shop', snapshot_id: 'snap-shop', locator: 'row', quote: 'quoted text' },
        ],
      }),
    ],
  });
}

function renderMatrix(bundle: Bundle, activeNodeId: string | null = null) {
  const onOpenEvidence = vi.fn<(claimIds: string[], title: string) => void>();
  const onSelectPart = vi.fn<(nodeId: string) => void>();
  render(
    <DisputeMatrixSection
      matrix={disputeMatrix(bundle)}
      activeNodeId={activeNodeId}
      onSelectPart={onSelectPart}
      onOpenEvidence={onOpenEvidence}
    />,
  );
  fireEvent.click(screen.getByText('Build differences'));
  return { onOpenEvidence, onSelectPart };
}

describe('DisputeMatrixSection', () => {
  it('says so when no two sources disagree', () => {
    renderMatrix(testBikeBundle);
    expect(screen.getByText('No differing published values are recorded.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('is one region under one heading, with a captioned table of the parts and the sources', () => {
    renderMatrix(disputedBundle());
    expect(screen.getByRole('region', { name: 'Build differences' })).toBeInTheDocument();
    expect(
      screen.getByText(/Compare published values with their source and build scope/),
    ).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(
      within(table).getByText('Different published values, with their applicability and source'),
    ).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: /Test Shop/ })).toBeInTheDocument();
    expect(within(table).getByRole('rowheader', { name: /Frame/ })).toBeInTheDocument();
    expect(within(table).queryByRole('columnheader', { name: 'Status' })).not.toBeInTheDocument();
  });

  it('shows the value each source gives, and a dash where the source is silent', () => {
    renderMatrix(disputedBundle());
    const table = screen.getByRole('table');
    expect(
      within(table).getByRole('button', {
        name: 'View evidence: Frame, material, Test Shop',
      }),
    ).toBeInTheDocument();
    expect(
      within(table).getByRole('button', {
        name: 'View evidence: Frame, material, Test Cycle Co.',
      }),
    ).toBeInTheDocument();
    // Each part has a source that says nothing about it: the frame lacks the trade desk, the wheelset the brand.
    expect(within(table).getAllByText('Not stated by this source')).toHaveLength(2);
  });

  it('labels an other-unit row and retains the published baseline for comparison', () => {
    const bundle = disputedBundle();
    const claim = bundle.claims.find((item) => item.id === 'rim-b');
    if (claim === undefined) throw new Error('missing wheelset claim');
    claim.scope = 'other_units';
    renderMatrix(bundle);
    expect(
      screen.getAllByText('Other-unit values, compared with the published build').length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByText("Applies to: This product's published build").length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText('Applies to: About a different model').length).toBeGreaterThan(0);
  });

  it('keeps mobile source values in the same order as the desktop columns', () => {
    renderMatrix(disputedBundle());
    const wheelsetValues = screen.getByLabelText('Source values for Wheelset');
    const publishers = within(wheelsetValues)
      .getAllByRole('term')
      .map((item) => item.textContent);
    expect(publishers).toEqual(['Test ShopShop listing', 'Test Trade DeskTrade note']);
  });

  it('opens the claim behind a value in the evidence drawer', () => {
    const { onOpenEvidence } = renderMatrix(disputedBundle());
    // The table and the list below it both hold the button; the table's is the first.
    fireEvent.click(
      must(
        screen.getAllByRole('button', {
          name: 'View evidence: Frame, material, Test Shop',
        })[0],
        'the table cell',
      ),
    );
    expect(onOpenEvidence).toHaveBeenCalledWith(['frame-b'], 'Test Shop');
  });

  it('keeps each listing value with its part, and selects a part from its row', () => {
    const { onSelectPart } = renderMatrix(disputedBundle(), 'wheelset');
    const table = screen.getByRole('table');
    expect(
      within(table).getByRole('button', {
        name: 'View evidence: Frame, material, Test Cycle Co.',
      }),
    ).toHaveTextContent('6061 aluminium');
    expect(
      within(table).getByRole('button', {
        name: 'View evidence: Frame, material, Test Shop',
      }),
    ).toHaveTextContent('Carbon');
    const wheel = within(table).getByRole('button', { name: 'Wheelset' });
    expect(wheel).toHaveAttribute('aria-current', 'true');
    fireEvent.click(within(table).getByRole('button', { name: 'Frame' }));
    expect(onSelectPart).toHaveBeenCalledWith('frame');
  });

  it('gives the same rows as a list below the table breakpoint', () => {
    renderMatrix(disputedBundle());
    // The list is hidden by CSS on a wide screen, so it is read here with hidden nodes included.
    const items = screen.getAllByRole('listitem', { hidden: true });
    expect(items).toHaveLength(2);
    expect(
      within(must(items[0], 'the first list item')).getByRole('button', {
        hidden: true,
        name: 'View evidence: Frame, material, Test Shop',
      }),
    ).toBeInTheDocument();
  });

  it('turns a property into words for the row label', () => {
    expect(propertyLabel('listed_model')).toBe('Listed model');
    expect(propertyLabel('material')).toBe('Material');
  });
});
