import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { testBikeEntry, testKettleEntry } from '../test/fixtures/catalog';

import { CatalogPage } from './CatalogPage';
import { summaryOf } from './model';

import type { CatalogEntry } from '../contract/schema';

beforeEach(() => {
  // The plates draw an illustration with an <img>; jsdom never fetches it, so there is nothing to stub.
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

function renderPage(entries: CatalogEntry[]) {
  return render(<CatalogPage entries={entries} base="/" />);
}

/**
 * Synthetic studies for the scale tests, built from the two fixtures with their own ids, numbers, titles and
 * categories. Every fifth study is revised later, so the revision order differs from the number order.
 */
function syntheticEntries(
  count: number,
  categories = ['Road bicycle', 'Coffee grinder', 'Trail shoe', 'Desk lamp', 'Kettle'],
): CatalogEntry[] {
  return Array.from({ length: count }, (_, index) => {
    const base = index % 2 === 0 ? testBikeEntry : testKettleEntry;
    const number = index + 1;
    const day = 1 + ((index * 7) % 28);
    return {
      ...base,
      id: `study-${number}`,
      number,
      title: `Study ${number} ${base.title}`,
      category: categories[index % categories.length],
      revised_at: `2026-03-${String(day).padStart(2, '0')}T09:00:00Z`,
      counts: { ...base.counts, parts: number % 20 },
    };
  });
}

describe('CatalogPage, a few studies', () => {
  it('shows one featured study with an Explore link whose description gives the finding and counts', () => {
    renderPage([testBikeEntry]);

    expect(screen.getByRole('heading', { level: 1, name: 'Object studies' })).toBeInTheDocument();
    const link = screen.getByRole('link', { name: `Explore ${testBikeEntry.title}` });
    expect(link).toHaveAttribute('href', '/items/test-bike/');
    expect(screen.getAllByRole('link', { name: `Explore ${testBikeEntry.title}` })).toHaveLength(1);
    expect(link).toHaveAccessibleDescription(
      `${summaryOf(testBikeEntry)} ${testBikeEntry.counts.parts} parts · ${testBikeEntry.counts.sources} sources · ${testBikeEntry.counts.open_questions} open questions`,
    );
    expect(screen.getByText('Field note 099 · Fictional test object')).toBeInTheDocument();
    expect(screen.getByText('Explore Test Bike')).toBeInTheDocument();
  });

  it('draws the thumbnail as a plain image with its size and lazy loading, and no alt text', () => {
    renderPage([testBikeEntry]);
    // An image with empty alt text has the presentation role, so it is found by that role.
    const image = screen.getAllByRole('presentation').find((element) => element.tagName === 'IMG');
    expect(image).toBeDefined();
    if (image === undefined) {
      return;
    }
    expect(image).toHaveAttribute('src', `/products/${testBikeEntry.illustration_path}`);
    const [width, height] = testBikeEntry.illustration_view_box ?? [1400, 800];
    expect(image).toHaveAttribute('width', String(width));
    expect(image).toHaveAttribute('height', String(height));
    expect(image).toHaveAttribute('loading', 'lazy');
    expect(image).toHaveAttribute('decoding', 'async');
    expect(image).toHaveAttribute('alt', '');
  });

  it('keeps the front-page masthead focused on the featured study', () => {
    renderPage([testBikeEntry, testKettleEntry]);
    expect(
      screen.getByText('Follow one object through its makers, materials and evidence.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Latest revision')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Explore Test Bike' })).toBeInTheDocument();
  });

  it('shows the parts in depth as chips, at most three', () => {
    renderPage([testKettleEntry]);
    const chips = screen.getByRole('list', { name: 'Parts in depth' });
    expect(within(chips).getAllByRole('listitem').length).toBeLessThanOrEqual(3);
    expect(within(chips).getAllByRole('listitem')).toHaveLength(
      Math.min(3, testKettleEntry.hero_labels.length),
    );
  });

  it('lists two studies in catalog-number order, whatever order they arrive in', () => {
    renderPage([testBikeEntry, testKettleEntry]);
    const links = screen.getAllByRole('link', { name: /^Explore / });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/items/test-kettle/',
      '/items/test-bike/',
    ]);
  });

  it('shows an unnumbered study from schema 2.0 without a number, and still links it', () => {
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
    const link = screen.getByRole('link', { name: 'Explore Legacy Kettle' });
    expect(link).toHaveAttribute('href', '/items/legacy-kettle/');
    expect(screen.queryByText(/Field note/)).not.toBeInTheDocument();
  });

  it('says so when the catalog is empty, and gives the method on the page', () => {
    renderPage([]);
    expect(screen.getByText('No studies have been published yet.')).toBeInTheDocument();
    fireEvent.click(screen.getByText('About the atlas'));
    expect(screen.getByRole('heading', { name: 'How the studies are made' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Read the method/ })).not.toBeInTheDocument();
  });

  it('puts the legend below the studies, each mark in words', () => {
    renderPage([testBikeEntry]);
    expect(screen.getByRole('group', { name: 'About the atlas' })).not.toHaveAttribute('open');
    fireEvent.click(screen.getByText('About the atlas'));
    const key = screen.getByRole('region', { name: 'How to read a study' });
    for (const term of ['Cited:', 'Context:', 'Company site:']) {
      expect(within(key).getByText(term)).toBeInTheDocument();
    }
    expect(within(key).queryByText('Possible path:')).not.toBeInTheDocument();
    const studies = screen.getByRole('heading', { name: 'Studies' });
    const legend = screen.getByRole('heading', { name: 'How to read a study' });
    expect(studies.compareDocumentPosition(legend) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows neither category chips nor search for a short catalog of one category', () => {
    renderPage([testBikeEntry]);
    expect(screen.queryByRole('group', { name: 'Filter by category' })).not.toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Sort by' })).not.toBeInTheDocument();
  });

  it('shows category chips once there are two categories, and the chips filter the list through the address', () => {
    renderPage([testBikeEntry, testKettleEntry]);
    const chips = screen.getByRole('group', { name: 'Filter by category' });
    fireEvent.click(within(chips).getByRole('button', { name: /Electric kettle/ }));
    expect(window.location.search).toBe('?category=Electric+kettle');
    expect(screen.getByRole('status')).toHaveTextContent('Showing 1 of 2 studies');
    expect(screen.queryByRole('link', { name: 'Explore Test Bike' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Electric kettle/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(window.location.search).toBe('');
    expect(screen.getByRole('link', { name: 'Explore Test Bike' })).toBeInTheDocument();
  });

  it('reads the filter from the address on load', () => {
    window.history.replaceState(null, '', '/?category=Fictional+test+object');
    renderPage([testBikeEntry, testKettleEntry]);
    expect(screen.getByRole('link', { name: 'Explore Test Bike' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Explore Test Kettle' })).not.toBeInTheDocument();
  });

  it('shows an empty result with a button that clears the filters', () => {
    window.history.replaceState(null, '', '/?q=no-such-word-here');
    renderPage([testBikeEntry, testKettleEntry, ...syntheticEntries(4)]);
    expect(screen.getByText('No studies match these filters.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(window.location.search).toBe('');
  });

  it('shows the search and the sort from six studies, and the search narrows the list', () => {
    const entries = [testBikeEntry, testKettleEntry, ...syntheticEntries(4)];
    renderPage(entries);
    const search = screen.getByRole('searchbox', { name: 'Search the studies' });
    fireEvent.change(search, { target: { value: 'kettle' } });
    expect(window.location.search).toBe('?q=kettle');
    expect(screen.getByRole('status')).toHaveTextContent(
      `Showing ${entries.filter((e) => e.title.toLowerCase().includes('kettle') || summaryOf(e).toLowerCase().includes('kettle')).length} of 6 studies`,
    );
  });

  it('orders by the latest revision when the sort is changed, and records it in the address', () => {
    const entries = syntheticEntries(6);
    renderPage(entries);
    fireEvent.change(screen.getByRole('combobox', { name: 'Sort by' }), {
      target: { value: 'revised' },
    });
    expect(window.location.search).toBe('?sort=revised');
    const first = screen.getAllByRole('link', { name: /^Explore / })[0];
    const newest = [...entries].sort((a, b) =>
      (b.revised_at ?? '').localeCompare(a.revised_at ?? ''),
    )[0];
    expect(first).toHaveAccessibleName(`Explore ${newest?.title ?? ''}`);
  });
});

describe('CatalogPage at scale', () => {
  it('renders no more than six plates per category until "Show all" is used, across 500 studies', () => {
    const entries = syntheticEntries(500);
    renderPage(entries);
    // Five categories, six plates each.
    expect(screen.getAllByRole('article')).toHaveLength(30);
    expect(
      within(screen.getByRole('region', { name: 'Studies' })).getAllByRole('heading', { level: 3 }),
    ).toHaveLength(5);
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('opens a category with "Show all", and closes it again with "Show fewer"', () => {
    const entries = syntheticEntries(500);
    renderPage(entries);
    const group = screen.getByRole('region', { name: 'Road bicycle' });
    fireEvent.click(within(group).getByRole('button', { name: /Show all 100 studies/ }));
    expect(within(group).getAllByRole('article')).toHaveLength(100);
    expect(screen.getAllByRole('article')).toHaveLength(124);
    fireEvent.click(within(group).getByRole('button', { name: 'Show fewer' }));
    expect(within(group).getAllByRole('article')).toHaveLength(6);
  });

  it('filters, groups and keeps the count right across 500 studies', () => {
    window.history.replaceState(null, '', '/?category=Desk+lamp');
    const entries = syntheticEntries(500);
    renderPage(entries);
    expect(screen.getByRole('status')).toHaveTextContent('Showing 100 of 500 studies');
    const groups = screen.getAllByRole('region');
    expect(groups.some((group) => group.getAttribute('aria-labelledby') !== null)).toBe(true);
    expect(screen.getAllByRole('article')).toHaveLength(6);
  });

  it('searches by a word in a title, across 500 studies, and matches every word', () => {
    window.history.replaceState(null, '', '/?q=study+499');
    renderPage(syntheticEntries(500));
    expect(screen.getByRole('status')).toHaveTextContent('Showing 1 of 500 studies');
    expect(screen.getByRole('link', { name: /Study 499/ })).toBeInTheDocument();
  });

  it('follows the address when the history moves, so Back restores the view before it', () => {
    renderPage(syntheticEntries(20));
    act(() => {
      window.history.pushState(null, '', '/?category=Trail+shoe');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.getByRole('status')).toHaveTextContent('Showing 4 of 20 studies');
    act(() => {
      window.history.replaceState(null, '', '/');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.getByRole('status')).toHaveTextContent('');
  });
});

describe('CatalogPage copy', () => {
  it('uses none of the banned interface words, in its studies, legend and method', () => {
    renderPage([testBikeEntry, testKettleEntry, ...syntheticEntries(8)]);
    const text = document.body.textContent;
    expect(text).not.toMatch(
      /\b(entry|entries|item|items|component|components|claims?|gaps?|catalogue|dossier)\b/i,
    );
  });
});
