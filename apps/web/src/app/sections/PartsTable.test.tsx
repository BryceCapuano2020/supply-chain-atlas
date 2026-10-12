import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { testKettleBundle } from '../../test/fixtures/kettle';
import { must } from '../../test/helpers';

import { evidenceText, PartsTable } from './PartsTable';

import type { Bundle } from '../../contract/types';

function renderTable(bundle: Bundle = testKettleBundle, activeNodeId: string | null = null) {
  const onSelectPart = vi.fn<(nodeId: string) => void>();
  const onOpenEvidence = vi.fn<(claimIds: string[], title: string) => void>();
  render(
    <PartsTable
      bundle={bundle}
      activeNodeId={activeNodeId}
      onSelectPart={onSelectPart}
      onOpenEvidence={onOpenEvidence}
    />,
  );
  return { onSelectPart, onOpenEvidence };
}

/** The rows of the wide table, without its header. */
function bodyRows(): HTMLElement[] {
  const table = screen.getByRole('table');
  return within(table).getAllByRole('row').slice(1);
}

describe('PartsTable', () => {
  it('is a region named for the parts, with a captioned table and one row per part', () => {
    renderTable();
    expect(screen.getByRole('region', { name: 'Parts' })).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByText('Parts and their listed models')).toBeInTheDocument();
    expect(bodyRows()).toHaveLength(5);
    expect(screen.getByRole('status')).toHaveTextContent('5 of 5 parts');
  });

  it('marks the researched parts and keeps the mobile rows compact', () => {
    renderTable();
    const heating = must(bodyRows()[0], 'row 0');
    expect(within(heating).getByText('in depth')).toBeInTheDocument();
    const lid = must(bodyRows()[2], 'row 2');
    expect(within(lid).queryByText('in depth')).not.toBeInTheDocument();
    expect(within(lid).queryByText('Factory')).not.toBeInTheDocument();
  });

  it('selects a part from its name, and marks the active part for a screen reader', () => {
    const { onSelectPart } = renderTable(testKettleBundle, 'body');
    const body = within(must(bodyRows()[1], 'row 1')).getByRole('button', { name: /^Body/ });
    expect(body).toHaveAttribute('aria-current', 'true');
    fireEvent.click(body);
    expect(onSelectPart).toHaveBeenCalledWith('body');
  });

  it('keeps filters and sorting in a quiet Refine disclosure', () => {
    renderTable();
    expect(screen.getByRole('group', { name: 'Show parts' })).not.toBeVisible();
    fireEvent.click(screen.getByText('Refine'));
    expect(screen.getByRole('group', { name: 'Show parts' })).toBeInTheDocument();
    expect(screen.getByLabelText('Sort by')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'label-ascending' } });
    expect(
      bodyRows().map((row) =>
        within(row).getByRole('rowheader').textContent.replace('in depth', '').trim(),
      ),
    ).toEqual(['Body', 'Cord', 'Heating element', 'Lid', 'Switch']);
  });

  it('searches every word, case-blind, and says how many parts are shown', () => {
    renderTable();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search parts' }), {
      target: { value: 'element WORKS' },
    });
    expect(bodyRows()).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('1 of 5 parts');

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search parts' }), {
      target: { value: 'no such part' },
    });
    expect(screen.getByText('No part matches this search and filter.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('filters by in-depth research and omits an equivalent factory filter', () => {
    renderTable();
    fireEvent.click(screen.getByText('Refine'));
    const cited = screen.getByRole('button', { name: 'Examined in depth' });
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(cited);
    expect(cited).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('button', { name: 'Factory unconfirmed' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('2 of 5 parts');
  });

  it('gives the same rows as a stacked list for a narrow screen', () => {
    renderTable();
    // The stacked list is hidden by CSS on a wide screen, so it is read here with hidden nodes included.
    expect(screen.getAllByRole('listitem', { hidden: true })).toHaveLength(5);
  });
});

describe('statement count wording', () => {
  it('counts statements without presenting a confidence score', () => {
    expect(evidenceText({ cited: 9, probable: 4 })).toBe('13 statements');
    expect(evidenceText({ cited: 0, probable: 0 })).toBe('None recorded');
  });
});
