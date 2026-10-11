import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type JSX } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';
import { makeBundle, makeClaim } from '../../test/helpers';

import { EvidenceDrawer } from './EvidenceDrawer';

const FRAME_CHAIN = ['c-frame-spec', 'c-frame-ship', 'c-frame-plant', 'c-material-industry'];

function Harness({ initial }: { initial: string[] | null }): JSX.Element {
  const [ids, setIds] = useState<string[] | null>(initial);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setIds(FRAME_CHAIN);
        }}
      >
        Open frame evidence
      </button>
      <button type="button">Outside control</button>
      <EvidenceDrawer
        bundle={testBikeBundle}
        claimIds={ids}
        title="Frame"
        onClose={() => {
          setIds(null);
        }}
      />
    </>
  );
}

afterEach(() => {
  document.body.style.overflow = '';
});

describe('EvidenceDrawer', () => {
  it('renders nothing while no claim set is selected', () => {
    render(<EvidenceDrawer bundle={testBikeBundle} claimIds={null} onClose={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('is a modal dialog labelled by its title, rendered at the body level', () => {
    render(
      <EvidenceDrawer
        bundle={testBikeBundle}
        claimIds={FRAME_CHAIN}
        title="Frame"
        onClose={vi.fn()}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Frame' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog.parentElement).toBe(document.body);
  });

  it('uses a default title when none is given', () => {
    render(<EvidenceDrawer bundle={testBikeBundle} claimIds={FRAME_CHAIN} onClose={vi.fn()} />);
    expect(screen.getByRole('dialog', { name: 'Selected evidence' })).toBeInTheDocument();
  });

  it('offers a contents list for a long selection and moves focus to the chosen finding', async () => {
    const user = userEvent.setup();
    const claims = Array.from({ length: 10 }, (_, index) => makeClaim({ id: `finding-${index}` }));
    const bundle = makeBundle({ claims: [...testBikeBundle.claims, ...claims] });
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoView,
    });
    render(
      <EvidenceDrawer
        bundle={bundle}
        claimIds={claims.map((claim) => claim.id)}
        onClose={vi.fn()}
      />,
    );
    await user.click(screen.getByText('Contents · 10 statements'));
    await user.click(screen.getByRole('button', { name: /finding-4/ }));
    const target = document.querySelector('[data-claim-id="finding-4"]');
    expect(target).toHaveFocus();
    expect(scrollIntoView).toHaveBeenCalledOnce();
  });

  it('groups claims under Cited then Context, with counts', () => {
    render(
      <EvidenceDrawer
        bundle={testBikeBundle}
        claimIds={FRAME_CHAIN}
        title="Frame"
        onClose={vi.fn()}
      />,
    );
    const headings = screen.getAllByRole('heading', { level: 3 });
    expect(headings.map((heading) => heading.textContent)).toEqual(['Cited 3', 'Context 1']);
    expect(screen.getAllByRole('article')).toHaveLength(4);

    const cited = screen.getByRole('region', { name: 'Cited 3' });
    expect(within(cited).getAllByRole('article')).toHaveLength(3);
    const probable = screen.getByRole('region', { name: 'Context 1' });
    expect(within(probable).getByText('Industry-level data')).toBeInTheDocument();
  });

  it('counts the quotes in each group that could not be checked again, in the group header', () => {
    const bundle = makeBundle({
      snapshots: testBikeBundle.snapshots.map((snapshot) =>
        snapshot.id === 'snap-brand'
          ? { ...snapshot, capture_method: 'web_extraction_unverified' }
          : snapshot,
      ),
    });
    render(
      <EvidenceDrawer bundle={bundle} claimIds={FRAME_CHAIN} title="Frame" onClose={vi.fn()} />,
    );
    const cited = screen.getByRole('region', { name: 'Cited 3' });
    expect(within(cited).getByText('3 quotes could not be checked again')).toBeInTheDocument();
    expect(within(cited).getAllByText('Not checked again')).toHaveLength(3);
    const probable = screen.getByRole('region', { name: 'Context 1' });
    expect(within(probable).queryByText(/could not be checked again/)).not.toBeInTheDocument();
  });

  it('says so when a group is empty', () => {
    render(
      <EvidenceDrawer
        bundle={testBikeBundle}
        claimIds={['c-material-industry']}
        title="Aluminium"
        onClose={vi.fn()}
      />,
    );
    const cited = screen.getByRole('region', { name: 'Cited 0' });
    expect(within(cited).getByText('None in this selection.')).toBeInTheDocument();
  });

  it('shows the empty state for an empty selection', () => {
    render(
      <EvidenceDrawer bundle={testBikeBundle} claimIds={[]} title="Nothing" onClose={vi.fn()} />,
    );
    expect(screen.getByText('No source establishes this yet.')).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
  });

  it('shows the empty state when no selected id resolves to a claim', () => {
    render(
      <EvidenceDrawer
        bundle={testBikeBundle}
        claimIds={['missing']}
        title="Nothing"
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('No source establishes this yet.')).toBeInTheDocument();
  });

  it('closes from the close button', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<EvidenceDrawer bundle={testBikeBundle} claimIds={FRAME_CHAIN} onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<EvidenceDrawer bundle={testBikeBundle} claimIds={FRAME_CHAIN} onClose={onClose} />);
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on a backdrop click', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<EvidenceDrawer bundle={testBikeBundle} claimIds={FRAME_CHAIN} onClose={onClose} />);
    await user.click(screen.getByTestId('evidence-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps Tab focus inside the dialog, wrapping in both directions', async () => {
    const user = userEvent.setup();
    render(<Harness initial={FRAME_CHAIN} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toContainElement(document.activeElement as HTMLElement);

    for (let step = 0; step < 40; step += 1) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    for (let step = 0; step < 40; step += 1) {
      await user.tab({ shift: true });
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
  }, 15_000);

  it('pulls focus back in when something outside gets focus', async () => {
    const user = userEvent.setup();
    render(<Harness initial={FRAME_CHAIN} />);
    const outside = screen.getByRole('button', { name: 'Outside control' });
    act(() => {
      outside.focus();
    });
    expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement);
    expect(outside).not.toHaveFocus();
    await user.keyboard('{Escape}');
  });

  it('restores focus to the element that opened it when it closes', async () => {
    const user = userEvent.setup();
    render(<Harness initial={null} />);
    const opener = screen.getByRole('button', { name: 'Open frame evidence' });
    await user.click(opener);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('locks body scroll while open and restores it on close', async () => {
    const user = userEvent.setup();
    document.body.style.overflow = 'scroll';
    render(<Harness initial={null} />);

    await user.click(screen.getByRole('button', { name: 'Open frame evidence' }));
    expect(document.body).toHaveStyle({ overflow: 'hidden' });

    await user.keyboard('{Escape}');
    expect(document.body).toHaveStyle({ overflow: 'scroll' });
  });

  it('resolves the selected ids against the bundle', () => {
    const bundle = makeBundle({
      claims: [
        ...testBikeBundle.claims,
        makeClaim({ id: 'extra', statement: 'An extra statement.' }),
      ],
    });
    render(<EvidenceDrawer bundle={bundle} claimIds={['extra']} title="Extra" onClose={vi.fn()} />);
    expect(screen.getByText('An extra statement.')).toBeInTheDocument();
  });
});
