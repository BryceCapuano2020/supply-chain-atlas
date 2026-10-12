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

  it('offers a quiet catalog return without repeating the study identity', () => {
    render(
      <SiteFrame base="/atlas-test/" item={item}>
        <main id="main">page</main>
      </SiteFrame>,
    );
    const crumbs = screen.getByRole('navigation', { name: 'Study navigation' });
    expect(crumbs).toHaveTextContent('All studies');
    expect(within(crumbs).getByRole('link', { name: 'Atlas: All studies' })).toHaveAttribute(
      'href',
      '/atlas-test/',
    );
    expect(crumbs).not.toHaveTextContent('Field note 001 · Test Bike');
  });

  it('shows the item footer facts and the data link on an item page only', () => {
    const { unmount } = render(
      <SiteFrame base="/" item={item}>
        <main id="main">page</main>
      </SiteFrame>,
    );
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByText('Researched')).toBeInTheDocument();
    expect(within(footer).getByText('Jan 20, 2026')).toBeInTheDocument();
    expect(within(footer).getByText('Feb 3, 2026')).toBeInTheDocument();
    expect(within(footer).getByRole('link', { name: 'Data (JSON)' })).toHaveAttribute(
      'href',
      '/products/test-bike/bundle.json',
    );
    const footerLinks = within(footer).getByRole('navigation', { name: 'Footer' });
    expect(within(footerLinks).getByRole('link', { name: 'Method' })).toHaveAttribute(
      'href',
      '#method',
    );
    expect(
      within(footerLinks)
        .getByRole('link', { name: 'Data (JSON)' })
        .compareDocumentPosition(within(footer).getByText('Researched')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    unmount();

    render(
      <SiteFrame base="/">
        <main id="main">page</main>
      </SiteFrame>,
    );
    expect(screen.queryByRole('link', { name: 'Data (JSON)' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Study navigation' })).not.toBeInTheDocument();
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
    const links = screen.getAllByRole('link', { name: 'Method' });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link).toHaveAttribute('href', '#method');
    }
  });

  it('offers a skip link for each of the first focus stops, in order', () => {
    render(
      <SiteFrame
        base="/"
        item={item}
        skips={[
          { href: '#journey-controls', label: 'Skip to the journey controls' },
          { href: '#parts', label: 'Skip to the parts table' },
        ]}
      >
        <main id="main">page</main>
      </SiteFrame>,
    );
    const links = screen.getAllByRole('link').filter((link) => link.className.includes('skip'));
    expect(links.map((link) => link.textContent)).toEqual([
      'Skip to the journey controls',
      'Skip to the parts table',
    ]);
    expect(links[1]).toHaveAttribute('href', '#parts');
  });

  it('does not link the catalog footer to itself, and offers the method there instead', () => {
    render(
      <SiteFrame base="/">
        <section id="method">
          <h2>Method</h2>
        </section>
        <main id="main">page</main>
      </SiteFrame>,
    );
    const footer = screen.getByRole('navigation', { name: 'Footer' });
    expect(within(footer).queryByRole('link', { name: 'All studies' })).not.toBeInTheDocument();
    expect(within(footer).getByRole('link', { name: 'Method' })).toHaveAttribute('href', '#method');
  });

  it('links an item footer back to the catalog as All studies', () => {
    render(
      <SiteFrame base="/" item={item}>
        <main id="main">page</main>
      </SiteFrame>,
    );
    expect(
      within(screen.getByRole('contentinfo')).getByRole('link', { name: 'All studies' }),
    ).toHaveAttribute('href', '/');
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
