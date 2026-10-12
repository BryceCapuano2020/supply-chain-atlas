import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SCOPE_LABEL, STATUS_LABEL } from '../../data';
import { testBikeBundle } from '../../test/fixtures/bundle';
import { fixtureClaim, makeBundle, makeClaim, must, withoutUrl } from '../../test/helpers';

import { ClaimCard } from './ClaimCard';

import type { ClaimScope, ClaimStatus } from '../../contract/types';

const STATUSES: ClaimStatus[] = [
  'documented',
  'manufacturer_claim',
  'inferred',
  'anecdotal',
  'owner_reported',
  'unknown',
  'industry_typical',
];

const SCOPES: ClaimScope[] = [
  'published_build',
  'company_context',
  'owner_unit',
  'other_units',
  'industry_context',
];

const FULL_SHA = '3b4c909498961957475a9408fede0dce94726e74ff5f2c87b980d3f2704191f6';

describe('ClaimCard', () => {
  it('shows the statement, tier, applicability and source quote first', () => {
    render(<ClaimCard bundle={testBikeBundle} claim={fixtureClaim('c-frame-spec')} />);
    expect(
      screen.getByText('The Test Bike frame is a 6061 aluminium alloy frame.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Cited')).toBeInTheDocument();
    expect(screen.getByText(`Applies to: ${SCOPE_LABEL.published_build}`)).toBeInTheDocument();
    expect(screen.getByRole('blockquote')).toHaveTextContent('6061 aluminium alloy frame');
  });

  it('labels a probable claim in words', () => {
    render(<ClaimCard bundle={testBikeBundle} claim={fixtureClaim('c-material-industry')} />);
    expect(screen.getByText('Context')).toBeInTheDocument();
    expect(screen.getByText(`Applies to: ${SCOPE_LABEL.industry_context}`)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Research details'));
    expect(screen.getByText(STATUS_LABEL.industry_typical)).toBeInTheDocument();
  });

  it.each(STATUSES)('shows the human label for status %s', (status) => {
    render(<ClaimCard bundle={testBikeBundle} claim={makeClaim({ id: 'x', status })} />);
    fireEvent.click(screen.getByText('Research details'));
    expect(screen.getByText(STATUS_LABEL[status])).toBeInTheDocument();
  });

  it.each(SCOPES)('shows the human label for scope %s', (scope) => {
    render(<ClaimCard bundle={testBikeBundle} claim={makeClaim({ id: 'x', scope })} />);
    expect(screen.getByText(`Applies to: ${SCOPE_LABEL[scope]}`)).toBeInTheDocument();
  });

  it('puts the exact quote in a blockquote with its locator', () => {
    render(<ClaimCard bundle={testBikeBundle} claim={fixtureClaim('c-frame-spec')} />);
    expect(screen.getByRole('blockquote')).toHaveTextContent('6061 aluminium alloy frame');
    fireEvent.click(screen.getByText('Research details'));
    expect(screen.getByText('frame specification')).toBeInTheDocument();
  });

  it('opens the source in a new tab with a hidden notice and safe rel', () => {
    render(<ClaimCard bundle={testBikeBundle} claim={fixtureClaim('c-frame-spec')} />);
    fireEvent.click(screen.getByText('Research details'));
    const link = screen.getByRole('link', { name: /Test Bike product page/ });
    expect(link).toHaveAttribute('href', 'https://example.test/test-bike');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noreferrer noopener');
    expect(link).toHaveTextContent('Test Bike product page, Test Cycle Co.');
    expect(within(link).getByText('(opens in a new tab)')).toBeInTheDocument();
  });

  it('shows plain text, not a link, when the source has no URL', () => {
    const bundle = makeBundle({
      sources: testBikeBundle.sources.map((source) =>
        source.id === 'src-brand' ? withoutUrl(source) : source,
      ),
    });
    render(<ClaimCard bundle={bundle} claim={fixtureClaim('c-frame-spec')} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('Test Bike product page')).toBeInTheDocument();
    expect(screen.getByText('Test Cycle Co.')).toBeInTheDocument();
    expect(screen.getByText('No public link')).toBeInTheDocument();
  });

  it('does not link a source whose URL is not http or https', () => {
    const bundle = makeBundle({
      sources: testBikeBundle.sources.map((source) =>
        source.id === 'src-brand' ? { ...source, url: 'javascript:alert(1)' } : source,
      ),
    });
    render(<ClaimCard bundle={bundle} claim={fixtureClaim('c-frame-spec')} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByText('No public link')).not.toBeInTheDocument();
  });

  it('shows the retrieved date in UTC as a time element', () => {
    render(<ClaimCard bundle={testBikeBundle} claim={fixtureClaim('c-frame-spec')} />);
    fireEvent.click(screen.getByText('Research details'));
    const time = screen.getByText('Jan 15, 2026, 9:00 AM UTC');
    expect(time.tagName).toBe('TIME');
    expect(time).toHaveAttribute('datetime', '2026-01-15T09:00:00Z');
  });

  it('shows the record ID as a short hash, with the full ID in its title, and copies the full ID', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

    render(<ClaimCard bundle={testBikeBundle} claim={fixtureClaim('c-frame-spec')} />);
    expect(screen.getByText('3b4c90949896…')).toHaveAttribute(
      'title',
      expect.stringContaining('Full record ID'),
    );
    expect(screen.queryByText('snap-brand')).not.toBeInTheDocument();
    expect(screen.getByText('Record ID')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Copy the full record ID' }));
    expect(writeText).toHaveBeenCalledWith(FULL_SHA);
    expect(await screen.findByText('Copied')).toBeInTheDocument();
  });

  it('reports a failed copy instead of claiming success', async () => {
    const user = userEvent.setup();
    const writeText = vi
      .fn<(text: string) => Promise<void>>()
      .mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

    render(<ClaimCard bundle={testBikeBundle} claim={fixtureClaim('c-frame-spec')} />);
    await user.click(screen.getByRole('button', { name: 'Copy the full record ID' }));
    expect(await screen.findByText('Copy failed')).toBeInTheDocument();
    expect(screen.queryByText('Copied')).not.toBeInTheDocument();
  });

  it('keeps the source quote visible and groups captured passage with quiet research details', () => {
    render(<ClaimCard bundle={testBikeBundle} claim={fixtureClaim('c-frame-spec')} />);
    const card = screen.getByRole('article');
    const details = within(card).getByText('Research details').closest('details');
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute('open');
    expect(within(card).getByRole('blockquote')).toHaveTextContent('6061 aluminium alloy frame');
    expect(details).toHaveTextContent(
      'Test Bike product page (fixture, fictional). 6061 aluminium alloy frame.',
    );
    expect(details?.querySelector('mark')).toHaveTextContent('6061 aluminium alloy frame');
  });

  it('copies a stable finding link and retains an applicable component selection', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(<ClaimCard bundle={testBikeBundle} claim={fixtureClaim('c-frame-spec')} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy link to this finding' }));
    const copied = new URL(writeText.mock.calls[0]?.[0] ?? 'https://example.test/');
    expect(writeText).toHaveBeenCalledOnce();
    expect(copied.toString()).toContain('claim=c-frame-spec');
    expect(copied.toString()).toContain('part=frame');
    expect(await screen.findByRole('button', { name: 'Link copied' })).toBeInTheDocument();
  });

  it('does not carry a selected part into a link for a non-component finding', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    window.history.replaceState({}, '', '/items/test-bike/?part=wheelset');
    render(
      <ClaimCard
        bundle={testBikeBundle}
        claim={makeClaim({ id: 'company-finding', subject_id: 'bike' })}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Copy link to this finding' }));
    const copied = new URL(writeText.mock.calls[0]?.[0] ?? 'https://example.test/');
    expect(copied.searchParams.get('claim')).toBe('company-finding');
    expect(copied.searchParams.has('part')).toBe(false);
    expect(await screen.findByRole('button', { name: 'Link copied' })).toBeInTheDocument();
  });

  it('keeps Japanese and Chinese quotes intact', () => {
    const quote = '成立于1995年';
    const bundle = makeBundle({
      snapshots: [
        {
          id: 'snap-cn',
          source_id: 'src-brand',
          original_url: null,
          capture_method: 'fixture',
          retrieved_at: '2026-01-15',
          content: `会社概要。${quote}。`,
          sha256: FULL_SHA,
        },
      ],
    });
    const claim = makeClaim({
      id: 'cn',
      citations: [{ source_id: 'src-brand', snapshot_id: 'snap-cn', locator: 'about', quote }],
    });
    render(<ClaimCard bundle={bundle} claim={claim} />);
    expect(screen.getByRole('blockquote')).toHaveTextContent(quote);
  });

  it('keeps a long quote and its line breaks intact', () => {
    const long = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.repeat(16) + '\nsecond line';
    const claim = makeClaim({
      id: 'long',
      citations: [
        { source_id: 'src-brand', snapshot_id: 'snap-brand', locator: 'table', quote: long },
      ],
    });
    render(<ClaimCard bundle={testBikeBundle} claim={claim} />);
    const quote = screen.getByRole('blockquote');
    // Whitespace is kept as written: the quote's line breaks are part of what the reader sees.
    expect(quote).toHaveTextContent(long, { normalizeWhitespace: false });
  });

  it('keeps every exact quote with its source without numbered citation boilerplate', () => {
    const claim = makeClaim({
      id: 'two',
      citations: [
        { source_id: 'src-brand', snapshot_id: 'snap-brand', locator: 'a', quote: 'one' },
        { source_id: 'src-industry', snapshot_id: 'snap-industry', locator: 'b', quote: 'two' },
      ],
    });
    render(<ClaimCard bundle={testBikeBundle} claim={claim} />);
    expect(screen.queryByText(/Citation [12] of 2/)).not.toBeInTheDocument();
    const citations = screen.getAllByRole('listitem');
    expect(citations).toHaveLength(2);
    const first = must(citations.at(0), 'first citation');
    const second = must(citations.at(1), 'second citation');
    expect(within(first).getByRole('link')).toHaveTextContent('Test Bike product page');
    expect(within(first).getByRole('blockquote')).toHaveTextContent('one');
    expect(within(second).getByRole('link')).toHaveTextContent('Test Industry Data Sheet');
    expect(within(second).getByRole('blockquote')).toHaveTextContent('two');
  });

  it('says so when a claim has no citation', () => {
    render(<ClaimCard bundle={testBikeBundle} claim={makeClaim({ id: 'bare', citations: [] })} />);
    expect(screen.getByText('No citation is recorded for this statement.')).toBeInTheDocument();
  });

  it('shows the owner statement with no public link', () => {
    const bundle = makeBundle({
      sources: [
        {
          id: 'owner',
          title: 'Owner statement in conversation',
          publisher: 'Bike owner',
          url: null,
          kind: 'owner_statement',
          retrieved_at: '2026-10-10T03:17:03Z',
        },
      ],
      snapshots: [
        {
          id: 'owner-text',
          source_id: 'owner',
          original_url: null,
          capture_method: 'human_web_extraction',
          retrieved_at: '2026-10-10T03:17:03Z',
          content: 'just bought it from the shop',
          sha256: FULL_SHA,
        },
      ],
    });
    const claim = makeClaim({
      id: 'owner-claim',
      status: 'owner_reported',
      scope: 'owner_unit',
      citations: [
        {
          source_id: 'owner',
          snapshot_id: 'owner-text',
          locator: 'conversation',
          quote: 'just bought it',
        },
      ],
    });
    render(<ClaimCard bundle={bundle} claim={claim} />);
    expect(screen.getByText("Owner's account")).toBeInTheDocument();
    expect(screen.getByText('Oct 10, 2026, 3:17 AM UTC')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('No public link')).toBeInTheDocument();
  });

  it('lists the statements of conflicting claims', () => {
    const other = makeClaim({
      id: 'other',
      statement: 'The other source gives a different grade.',
    });
    const bundle = makeBundle({ claims: [...testBikeBundle.claims, other] });
    const claim = makeClaim({ id: 'mine', conflicts_with: ['other'] });
    render(<ClaimCard bundle={bundle} claim={claim} />);
    const section = screen.getByText('Another source says').closest('div');
    expect(section).not.toBeNull();
    expect(
      within(section as HTMLElement).getByText('The other source gives a different grade.'),
    ).toBeInTheDocument();
  });

  it('lists the statements of the claims it is based on', () => {
    const premise = makeClaim({ id: 'premise', statement: 'A listing names the module.' });
    const bundle = makeBundle({ claims: [...testBikeBundle.claims, premise] });
    const claim = makeClaim({ id: 'derived', premise_claim_ids: ['premise'] });
    render(<ClaimCard bundle={bundle} claim={claim} />);
    const section = screen.getByText('Based on').closest('div');
    expect(section).not.toBeNull();
    expect(
      within(section as HTMLElement).getByText('A listing names the module.'),
    ).toBeInTheDocument();
  });

  it('falls back to the raw source id when the source is not in the bundle', () => {
    const claim = makeClaim({
      id: 'orphan',
      citations: [
        { source_id: 'src-missing', snapshot_id: 'snap-missing', locator: 'x', quote: 'y' },
      ],
    });
    render(<ClaimCard bundle={testBikeBundle} claim={claim} />);
    expect(screen.getByText('src-missing')).toBeInTheDocument();
    expect(screen.getByText('snap-missing')).toBeInTheDocument();
  });
});

/** The fixture with its brand snapshot's page marked as one that could not be checked again. */
function unverifiedBrandBundle() {
  return makeBundle({
    snapshots: testBikeBundle.snapshots.map((snapshot) =>
      snapshot.id === 'snap-brand'
        ? { ...snapshot, capture_method: 'web_extraction_unverified' }
        : snapshot,
    ),
  });
}

describe('ClaimCard unverified captures', () => {
  it('marks a citation whose page could not be checked again, in words', () => {
    render(<ClaimCard bundle={unverifiedBrandBundle()} claim={fixtureClaim('c-frame-spec')} />);
    expect(screen.getByText('Not checked again')).toBeInTheDocument();
    expect(
      screen.getByText(
        'This page could not be checked again on the research date to confirm the quote.',
      ),
    ).toBeInTheDocument();
  });

  it('shows no marker on a citation whose page was verified', () => {
    render(<ClaimCard bundle={testBikeBundle} claim={fixtureClaim('c-frame-spec')} />);
    expect(screen.queryByText('Not checked again')).not.toBeInTheDocument();
  });

  it('marks only the citations that are unverified', () => {
    const bundle = makeBundle({
      snapshots: [
        ...testBikeBundle.snapshots,
        {
          ...must(testBikeBundle.snapshots[0], 'a snapshot'),
          id: 'snap-unverified',
          capture_method: 'web_extraction_unverified',
        },
      ],
    });
    const claim = makeClaim({
      id: 'c-mixed',
      citations: [
        { source_id: 'src-brand', snapshot_id: 'snap-brand', locator: 'a', quote: 'verified' },
        { source_id: 'src-brand', snapshot_id: 'snap-unverified', locator: 'b', quote: 'unseen' },
      ],
    });
    render(<ClaimCard bundle={bundle} claim={claim} />);
    expect(screen.getAllByText('Not checked again')).toHaveLength(1);
    expect(screen.getByText('unseen')).toBeInTheDocument();
  });
});
