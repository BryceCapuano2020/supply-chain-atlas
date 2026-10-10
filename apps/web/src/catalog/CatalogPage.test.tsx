import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { testBikeEntry, testKettleEntry } from '../test/fixtures/catalog';

import { CatalogPage } from './CatalogPage';
import { summaryOf } from './model';

import type { CatalogEntry } from '../contract/schema';

beforeEach(() => {
  // The plate draws an illustration. These tests check the page, so the drawing is never fetched.
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>(() => undefined)),
  );
});

function renderPage(entries: CatalogEntry[]) {
  return render(<CatalogPage entries={entries} base="/" />);
}

describe('CatalogPage', () => {
  it('shows one entry as a full row that links to its item, and the page still reads as a page', () => {
    renderPage([testBikeEntry]);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Supply Chain Atlas' }),
    ).toBeInTheDocument();
    const row = screen.getByRole('link', { name: testBikeEntry.title });
    expect(row).toHaveAttribute('href', '/items/test-bike/');
    expect(within(row).getByText('Fictional test object')).toBeInTheDocument();
    expect(within(row).getByText(summaryOf(testBikeEntry))).toBeInTheDocument();
    expect(within(row).getByText('099')).toBeInTheDocument();
    expect(screen.getByText('1 study')).toBeInTheDocument();
  });

  it('shows the masthead facts: the number of studies, the parts traced and the latest revision', () => {
    renderPage([testBikeEntry, testKettleEntry]);
    expect(screen.getByText('Parts traced')).toBeInTheDocument();
    expect(screen.getByText('Latest revision')).toBeInTheDocument();
    // The date also appears on the kettle's own row, so the masthead's copy is one of several.
    expect(screen.getAllByText('23 Jan 2026').length).toBeGreaterThan(0);
  });

  it('lists the counts in the order the catalog gives them', () => {
    renderPage([testBikeEntry]);
    const counts = screen.getByRole('list', { name: 'Counts' });
    const { counts: derived } = testBikeEntry;
    expect(counts).toHaveTextContent(`${derived.parts} parts`);
    expect(counts).toHaveTextContent(`${derived.sources} sources`);
    expect(counts).toHaveTextContent(`${derived.cited} cited`);
    expect(counts).toHaveTextContent(`${derived.probable} probable`);
    expect(counts).toHaveTextContent(`${derived.open_questions} open questions`);
  });

  it('lists two entries in catalog-number order, whatever order they arrive in', () => {
    renderPage([testBikeEntry, testKettleEntry]);
    const links = screen.getAllByRole('link', { name: /^Test (Bike|Kettle)$/ });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/items/test-kettle/',
      '/items/test-bike/',
    ]);
    expect(screen.getByText('2 studies')).toBeInTheDocument();
  });

  it('shows an entry from schema 2.0 without a number or category, and still links it', () => {
    const legacy: CatalogEntry = {
      ...testKettleEntry,
      id: 'legacy-kettle',
      title: 'Legacy Kettle',
      schema_version: '2.0',
      number: undefined,
      category: undefined,
      summary: undefined,
      revised_at: undefined,
    };
    renderPage([legacy]);
    const row = screen.getByRole('link', { name: 'Legacy Kettle' });
    expect(row).toHaveAttribute('href', '/items/legacy-kettle/');
    expect(within(row).queryByText('No.')).not.toBeInTheDocument();
    // Without a summary, the subtitle stands in for it, so the text appears in both places.
    expect(within(row).getAllByText(summaryOf(legacy))).toHaveLength(2);
  });

  it('says so when the catalog is empty, and gives no method link to an item', () => {
    renderPage([]);
    expect(screen.getByText('No entries have been published yet.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Read the method/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'How the studies are made' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'In preparation' })).not.toBeInTheDocument();
  });

  it('links the method section to the first item', () => {
    renderPage([testBikeEntry, testKettleEntry]);
    expect(screen.getByRole('link', { name: 'Read the method for Test Kettle' })).toHaveAttribute(
      'href',
      '/items/test-kettle/#method',
    );
  });

  it('renders the four marks of the legend, each in words', () => {
    renderPage([testBikeEntry]);
    const key = screen.getByRole('region', { name: 'How to read an entry' });
    for (const term of ['Cited:', 'Probable:', 'Company site:', 'Possible path:']) {
      expect(within(key).getByText(term)).toBeInTheDocument();
    }
  });
});
