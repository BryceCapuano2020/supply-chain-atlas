import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';
import { makeBundle } from '../test/helpers';

import { Method } from './Method';

describe('Method', () => {
  it('explains the four marks in one sentence each, in the words of the legend', () => {
    render(<Method bundle={testBikeBundle} bundleUrl="/bundle.json" />);
    expect(screen.getByText('Cited:')).toBeInTheDocument();
    expect(
      screen.getByText(
        /quoted source supports the statement; its scope shows what it applies to\./,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Context:')).toBeInTheDocument();
    expect(
      screen.getByText(
        /background information or inference; the scope shows what the statement applies to\./,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Company site:')).toBeInTheDocument();
    expect(screen.getByText('Possible path:')).toBeInTheDocument();
    expect(
      screen.getByText(/not a recorded shipment; drawn to show distance\./),
    ).toBeInTheDocument();
  });

  it('has the one heading, the facts table and the data download', () => {
    render(<Method bundle={testBikeBundle} bundleUrl="/bundle.json" />);
    expect(
      screen.getByRole('heading', { level: 2, name: 'Research method and data' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText('Research method and data'));
    expect(screen.getByRole('table', { name: 'About this study' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Download the data (JSON)' })).toHaveAttribute(
      'href',
      '/bundle.json',
    );
  });

  it('says nothing about re-verification when every capture was verified', () => {
    render(<Method bundle={testBikeBundle} bundleUrl="/bundle.json" />);
    expect(screen.queryByText(/could not be checked again/)).not.toBeInTheDocument();
  });

  it('counts the quotes that could not be checked again across the bundle', () => {
    const bundle = makeBundle({
      snapshots: testBikeBundle.snapshots.map((snapshot) =>
        snapshot.id === 'snap-brand'
          ? { ...snapshot, capture_method: 'web_extraction_unverified' }
          : snapshot,
      ),
    });
    render(<Method bundle={bundle} bundleUrl="/bundle.json" />);
    // Every fixture claim that cites the brand snapshot: one quote each.
    const brandQuotes = bundle.claims.filter((claim) =>
      claim.citations.some((citation) => citation.snapshot_id === 'snap-brand'),
    ).length;
    expect(
      screen.getByText(`${brandQuotes} quotes could not be checked again.`, { exact: false }),
    ).toBeInTheDocument();
  });
});
