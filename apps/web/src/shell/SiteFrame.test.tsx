import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { NotFound } from './NotFound';
import { SiteFrame, type ItemChrome } from './SiteFrame';

const item: ItemChrome = {
  id: 'test-bike',
  fieldNote: 'Field note 001',
  title: 'Test Bike',
  researchedAt: '2026-01-20T09:00:00Z',
  revisedAt: '2026-02-03T09:00:00Z',
};

describe('SiteFrame', () => {
  it('starts with a skip link to the page, then one top bar and one footer', () => {
    render(
      <SiteFrame base="/">
        <main id="main">page</main>
      </SiteFrame>,
    );
    const skip = screen.getByRole('link', { name: 'Skip to content' });
    expect(skip).toHaveAttribute('href', '#main');
    expect(screen.getByRole('banner')).toHaveTextContent('Supply Chain Atlas');
    expect(screen.getByRole('contentinfo')).toHaveTextContent(
      'Set in Newsreader, DM Sans and DM Mono.',
    );
    expect(screen.getByRole('contentinfo')).toHaveTextContent(
      'The site sets no cookies and loads nothing from third parties.',
    );
  });

  it('takes the breadcrumb from the item, and links the atlas back to the catalog', () => {
    render(
      <SiteFrame base="/atlas-test/" item={item}>
        <main id="main">page</main>
      </SiteFrame>,
    );
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(crumbs).toHaveTextContent('Atlas');
    expect(within(crumbs).getByRole('link', { name: 'Atlas' })).toHaveAttribute(
      'href',
      '/atlas-test/',
    );
    expect(within(crumbs).getByText('Field note 001 · Test Bike')).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('shows the item footer facts and the data link on an item page only', () => {
    const { unmount } = render(
      <SiteFrame base="/" item={item}>
        <main id="main">page</main>
      </SiteFrame>,
    );
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByText('Researched')).toBeInTheDocument();
    expect(within(footer).getByText('20 Jan 2026')).toBeInTheDocument();
    expect(within(footer).getByText('3 Feb 2026')).toBeInTheDocument();
    expect(within(footer).getByRole('link', { name: 'Data (JSON)' })).toHaveAttribute(
      'href',
      '/products/test-bike/bundle.json',
    );
    unmount();

    render(
      <SiteFrame base="/">
        <main id="main">page</main>
      </SiteFrame>,
    );
    expect(screen.queryByRole('link', { name: 'Data (JSON)' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).not.toBeInTheDocument();
  });

  it('hides the top bar and the footer in the recording view', () => {
    render(
      <SiteFrame base="/" item={item} bare>
        <main id="main">page</main>
      </SiteFrame>,
    );
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Skip to content' })).not.toBeInTheDocument();
    expect(screen.getByText('page')).toBeInTheDocument();
  });

  it('moves to the method section on this page when there is one', () => {
    render(
      <SiteFrame base="/">
        <section id="method">
          <h2>Method</h2>
        </section>
        <main id="main">page</main>
      </SiteFrame>,
    );
    const link = screen.getByRole('link', { name: 'How this was researched' });
    expect(link).toHaveAttribute('href', '#method');
  });
});

describe('NotFound', () => {
  it('says the address names nothing and offers the catalog', () => {
    render(<NotFound base="/atlas-test/" />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'This page is not in the atlas.' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the catalog' })).toHaveAttribute(
      'href',
      '/atlas-test/',
    );
  });
});
