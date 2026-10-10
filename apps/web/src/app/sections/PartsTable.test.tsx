import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { testKettleBundle } from '../../test/fixtures/kettle';
import { must } from '../../test/helpers';

import { evidenceText, PartsTable, splitShares } from './PartsTable';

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
    expect(within(table).getByText(/Parts, with the value each listing gives/)).toBeInTheDocument();
    expect(bodyRows()).toHaveLength(5);
    expect(screen.getByRole('status')).toHaveTextContent('5 of 5 parts');
  });

  it('marks the traced parts and names each maker, or says none is named', () => {
    renderTable();
    const heating = must(bodyRows()[0], 'row 0');
    expect(within(heating).getByText('in depth')).toBeInTheDocument();
    expect(within(heating).getByText('Test Element Works')).toBeInTheDocument();
    const lid = must(bodyRows()[2], 'row 2');
    expect(within(lid).queryByText('in depth')).not.toBeInTheDocument();
    expect(within(lid).getAllByText('not named in any source').length).toBeGreaterThan(0);
  });

  it('selects a part from its name, and marks the active part for a screen reader', () => {
    const { onSelectPart } = renderTable(testKettleBundle, 'body');
    const body = within(must(bodyRows()[1], 'row 1')).getByRole('button', { name: /^Body/ });
    expect(body).toHaveAttribute('aria-current', 'true');
    fireEvent.click(body);
    expect(onSelectPart).toHaveBeenCalledWith('body');
  });

  it("opens a part's evidence from its evidence button", () => {
    const { onOpenEvidence } = renderTable();
    fireEvent.click(
      within(must(bodyRows()[0], 'row 0')).getByRole('button', {
        name: 'All evidence for Heating element',
      }),
    );
    expect(onOpenEvidence).toHaveBeenCalledTimes(1);
    expect(onOpenEvidence.mock.calls[0]?.[1]).toBe('Heating element');
  });

  it('sorts by a column from its header, with aria-sort on the active column', () => {
    renderTable();
    const table = screen.getByRole('table');
    const number = within(table).getByRole('columnheader', { name: /No\./ });
    expect(number).toHaveAttribute('aria-sort', 'ascending');
    const part = within(table).getByRole('columnheader', { name: /^Part/ });
    expect(part).toHaveAttribute('aria-sort', 'none');

    fireEvent.click(within(part).getByRole('button', { name: /^Part/ }));
    expect(part).toHaveAttribute('aria-sort', 'ascending');
    expect(number).toHaveAttribute('aria-sort', 'none');
    expect(
      bodyRows().map((row) =>
        within(row).getByRole('rowheader').textContent.replace('in depth', '').trim(),
      ),
    ).toEqual(['Body', 'Cord', 'Heating element', 'Lid', 'Switch']);

    fireEvent.click(within(part).getByRole('button', { name: /^Part/ }));
    expect(part).toHaveAttribute('aria-sort', 'descending');
  });

  it('sorts open questions most first, then flips it when the column is pressed again', () => {
    renderTable();
    const table = screen.getByRole('table');
    const open = within(table).getByRole('columnheader', { name: /Open questions/ });
    fireEvent.click(within(open).getByRole('button', { name: /Open questions/ }));
    expect(open).toHaveAttribute('aria-sort', 'descending');
    fireEvent.click(within(open).getByRole('button', { name: /Open questions/ }));
    expect(open).toHaveAttribute('aria-sort', 'ascending');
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

  it('filters by evidence with pressed chips', () => {
    renderTable();
    const cited = screen.getByRole('button', { name: 'Cited only' });
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(cited);
    expect(cited).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Has probable' }));
    expect(screen.getByRole('status')).toHaveTextContent(/\d of 5 parts/);
  });

  it('gives the same rows as a stacked list for a narrow screen', () => {
    renderTable();
    // The stacked list is hidden by CSS on a wide screen, so it is read here with hidden nodes included.
    expect(screen.getAllByRole('listitem', { hidden: true })).toHaveLength(5);
  });
});

describe('evidence text and bar', () => {
  it('states the split in words, and says when a part has no statements', () => {
    expect(evidenceText({ cited: 9, probable: 4 })).toBe('9 cited · 4 probable');
    expect(evidenceText({ cited: 0, probable: 0 })).toBe('No statements');
  });

  it('gives the cited share of the bar, with the two shares adding to one hundred', () => {
    expect(splitShares({ cited: 1, probable: 3 })).toEqual({ cited: 25, probable: 75 });
    expect(splitShares({ cited: 0, probable: 0 })).toEqual({ cited: 0, probable: 0 });
  });
});
