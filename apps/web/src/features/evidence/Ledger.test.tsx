import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';
import { makeBundle, makeClaim } from '../../test/helpers';

import { Ledger } from './Ledger';

import type { Bundle } from '../../contract/types';

const FRAME_CHAIN = ['c-frame-spec', 'c-frame-ship', 'c-frame-plant', 'c-material-industry'];

/** Adds a component with only a cited claim, so the cited-only filter has a row to match. */
function bundleWithCitedFork(): Bundle {
  return makeBundle({
    nodes: [
      ...testBikeBundle.nodes,
      {
        id: 'fork',
        label: 'Fork',
        kind: 'component',
        category: 'fork',
        chain_tier: 1,
        claim_ids: ['c-fork'],
      },
    ],
    claims: [
      ...testBikeBundle.claims,
      makeClaim({
        id: 'c-fork',
        subject_id: 'fork',
        predicate: 'listed_model',
        value: 'Fork model X',
      }),
    ],
  });
}

function renderLedger(bundle: Bundle = testBikeBundle, activeNodeId: string | null = null) {
  const onSelectNode = vi.fn<(id: string) => void>();
  const onOpenEvidence = vi.fn<(claimIds: string[], title: string) => void>();
  render(
    <Ledger
      bundle={bundle}
      activeNodeId={activeNodeId}
      onSelectNode={onSelectNode}
      onOpenEvidence={onOpenEvidence}
    />,
  );
  return { onSelectNode, onOpenEvidence };
}

/** The list item for a component, found through its visible name. */
function rowFor(name: string): HTMLElement {
  const row = screen.queryByText(name, { selector: 'span' })?.closest('li');
  if (row === null || row === undefined) {
    throw new Error(`No row for ${name}`);
  }
  return row;
}

/** The row's select button (the first button in the row, before its evidence control). */
function selectFor(name: string): HTMLElement {
  const [select] = within(rowFor(name)).getAllByRole('button');
  if (select === undefined) {
    throw new Error(`No select button for ${name}`);
  }
  return select;
}

describe('Ledger', () => {
  it('lists one row per component in bundle order, numbered', () => {
    renderLedger();
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(/^01Frame/);
    expect(rows[1]).toHaveTextContent(/^02Wheelset/);
  });

  it('shows the headline value, and labels a probable one in words', () => {
    renderLedger();
    expect(within(rowFor('Frame')).getByText('6061 aluminium alloy')).toBeInTheDocument();
    expect(within(rowFor('Frame')).queryByText('Probable')).not.toBeInTheDocument();
    expect(within(rowFor('Wheelset')).getByText('alloy or carbon')).toBeInTheDocument();
    expect(within(rowFor('Wheelset')).getByText('Probable')).toBeInTheDocument();
  });

  it('counts cited and probable claims for the node and its upstream chain', () => {
    renderLedger();
    expect(within(rowFor('Frame')).getByText('3 cited statements')).toBeInTheDocument();
    expect(within(rowFor('Frame')).getByText('1 probable statements')).toBeInTheDocument();
    expect(within(rowFor('Wheelset')).getByText('0 cited statements')).toBeInTheDocument();
    expect(within(rowFor('Wheelset')).getByText('1 probable statements')).toBeInTheDocument();
  });

  it('marks hero parts in words', () => {
    renderLedger();
    expect(screen.getAllByText('Hero part')).toHaveLength(2);
  });

  it('selects a node when its row is clicked', async () => {
    const user = userEvent.setup();
    const { onSelectNode, onOpenEvidence } = renderLedger();
    await user.click(selectFor('Wheelset'));
    expect(onSelectNode).toHaveBeenCalledWith('wheelset');
    expect(onOpenEvidence).not.toHaveBeenCalled();
  });

  it('marks the active row with aria-current', () => {
    renderLedger(testBikeBundle, 'frame');
    expect(selectFor('Frame')).toHaveAttribute('aria-current', 'true');
    expect(selectFor('Wheelset')).not.toHaveAttribute('aria-current');
  });

  it('opens the evidence for a node and its upstream chain from its own control', async () => {
    const user = userEvent.setup();
    const { onSelectNode, onOpenEvidence } = renderLedger();
    await user.click(screen.getByRole('button', { name: 'Open evidence for Frame' }));
    expect(onOpenEvidence).toHaveBeenCalledWith(FRAME_CHAIN, 'Frame');
    expect(onSelectNode).not.toHaveBeenCalled();
  });

  it('filters rows by label and claim value as you type', async () => {
    const user = userEvent.setup();
    renderLedger();
    const search = screen.getByRole('searchbox', { name: 'Search parts' });
    await user.type(search, 'carbon');
    expect(screen.queryByText('Frame', { selector: 'span' })).not.toBeInTheDocument();
    expect(rowFor('Wheelset')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Showing 1 of 2 parts');

    await user.clear(search);
    await user.type(search, 'wheelset');
    expect(rowFor('Wheelset')).toBeInTheDocument();
    expect(screen.queryByText('Frame', { selector: 'span' })).not.toBeInTheDocument();
  });

  it('matches claim values case-insensitively', async () => {
    const user = userEvent.setup();
    renderLedger();
    await user.type(screen.getByRole('searchbox'), 'ALUMINIUM');
    expect(rowFor('Frame')).toBeInTheDocument();
    expect(screen.queryByText('Wheelset', { selector: 'span' })).not.toBeInTheDocument();
  });

  it('shows an empty state when nothing matches', async () => {
    const user = userEvent.setup();
    renderLedger();
    await user.type(screen.getByRole('searchbox'), 'zzz');
    expect(screen.getByText('No part matches this search and filter.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Showing 0 of 2 parts');
  });

  it('focuses the search field with the slash key when nothing is focused', async () => {
    const user = userEvent.setup();
    renderLedger();
    expect(document.body).toHaveFocus();
    await user.keyboard('/');
    expect(screen.getByRole('searchbox')).toHaveFocus();
  });

  it('types a slash into the search field instead of re-focusing it', async () => {
    const user = userEvent.setup();
    renderLedger();
    const search = screen.getByRole('searchbox');
    await user.click(search);
    await user.keyboard('/');
    expect(search).toHaveValue('/');
  });

  it('shows the slash hint next to the search field', () => {
    renderLedger();
    expect(screen.getByText(/to search/)).toHaveTextContent('Press / to search');
    expect(screen.getByRole('searchbox')).toHaveAccessibleDescription('Press / to search');
  });

  it('filters to cited-only rows and to rows with probable claims', async () => {
    const user = userEvent.setup();
    renderLedger(bundleWithCitedFork());
    const all = screen.getByRole('button', { name: 'All' });
    const citedOnly = screen.getByRole('button', { name: 'Cited only' });
    const hasProbable = screen.getByRole('button', { name: 'Has probable' });
    expect(all).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('listitem')).toHaveLength(3);

    await user.click(citedOnly);
    expect(citedOnly).toHaveAttribute('aria-pressed', 'true');
    expect(all).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(rowFor('Fork')).toBeInTheDocument();

    await user.click(hasProbable);
    expect(screen.getAllByRole('listitem').map((item) => item.textContent.slice(0, 4))).toEqual([
      '01Fr',
      '02Wh',
    ]);
  });

  it('combines a filter with the search', async () => {
    const user = userEvent.setup();
    renderLedger(bundleWithCitedFork());
    await user.click(screen.getByRole('button', { name: 'Has probable' }));
    await user.type(screen.getByRole('searchbox'), 'fork');
    expect(screen.getByText('No part matches this search and filter.')).toBeInTheDocument();
  });

  it('says so when the bundle has no components', () => {
    renderLedger(
      makeBundle({ nodes: testBikeBundle.nodes.filter((node) => node.kind !== 'component') }),
    );
    expect(screen.getByRole('status')).toHaveTextContent('This bundle lists no parts.');
    expect(screen.getByText('No parts are recorded for this product.')).toBeInTheDocument();
  });

  it('announces the result count politely', () => {
    renderLedger();
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent('Showing 2 of 2 parts');
  });
});
