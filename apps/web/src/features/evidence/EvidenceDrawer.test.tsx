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
  const openIds = initial ?? FRAME_CHAIN;
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setIds(openIds);
        }}
      >
        Open frame evidence
      </button>
      <button type="button">Outside control</button>
      <EvidenceDrawer
        bundle={testBikeBundle}
        claimIds={ids}
        allClaimIds={FRAME_CHAIN}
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

  it('opens on the current finding and offers the complete part evidence as a secondary view', async () => {
    const user = userEvent.setup();
    render(
      <EvidenceDrawer
        bundle={testBikeBundle}
        claimIds={['c-frame-spec']}
        allClaimIds={FRAME_CHAIN}
        title="Frame materials"
        onClose={vi.fn()}
      />,
    );
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(
      screen.getByText('The Test Bike frame is a 6061 aluminium alloy frame.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /All evidence for this part/ }));
    expect(screen.getAllByRole('article')).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Back to this finding' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Back to this finding' }));
    expect(screen.getAllByRole('article')).toHaveLength(1);
  });

  it('starts focused again when the same request is reopened after viewing all part evidence', async () => {
    const user = userEvent.setup();
    render(<Harness initial={['c-frame-spec']} />);
    const opener = screen.getByRole('button', { name: 'Open frame evidence' });
    await user.click(screen.getByRole('button', { name: /All evidence for this part/ }));
    expect(screen.getAllByRole('article')).toHaveLength(FRAME_CHAIN.length);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await user.click(opener);
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.getByRole('button', { name: /All evidence for this part/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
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
    expect(headings.map((heading) => heading.textContent)).toEqual(['Cited', 'Context']);
    expect(screen.getAllByRole('article')).toHaveLength(4);

    const cited = screen.getByRole('region', { name: 'Cited' });
    expect(within(cited).getAllByRole('article')).toHaveLength(3);
    const probable = screen.getByRole('region', { name: 'Context' });
    expect(within(probable).getAllByRole('article')).toHaveLength(1);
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
    const cited = screen.getByRole('region', { name: 'Cited' });
    expect(within(cited).getByText('3 quotes could not be checked again')).toBeInTheDocument();
    expect(within(cited).getAllByText('Not checked again')).toHaveLength(3);
    const probable = screen.getByRole('region', { name: 'Context' });
    expect(within(probable).queryByText(/could not be checked again/)).not.toBeInTheDocument();
  });

  it('omits the empty tier group when the selection is cited only', () => {
    render(
      <EvidenceDrawer
        bundle={testBikeBundle}
        claimIds={['c-frame-spec']}
        title="Frame"
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole('region', { name: 'Cited' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Context' })).not.toBeInTheDocument();
  });

  it('shows the empty state for an empty selection', () => {
    render(
      <EvidenceDrawer bundle={testBikeBundle} claimIds={[]} title="Nothing" onClose={vi.fn()} />,
    );
    expect(screen.getByText('No source establishes this yet.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Cited' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Context' })).not.toBeInTheDocument();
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

  it('skips controls inside closed research details and includes them when opened', async () => {
    const user = userEvent.setup();
    render(
      <EvidenceDrawer
        bundle={testBikeBundle}
        claimIds={['c-frame-spec']}
        allClaimIds={FRAME_CHAIN}
        onClose={vi.fn()}
      />,
    );
    const close = screen.getByRole('button', { name: 'Close' });
    const researchDetails = screen.getByText('Research details').closest('details');
    if (researchDetails === null) throw new Error('research details disclosure missing');
    const nested = document.createElement('details');
    const nestedSummary = document.createElement('summary');
    nestedSummary.textContent = 'Nested disclosure';
    nested.append(nestedSummary);
    researchDetails.append(nested);
    close.focus();
    await user.tab({ shift: true });
    // The last visible stop is the finding link; the Copy hash button is inside closed details.
    expect(screen.getByRole('button', { name: 'Copy link to this finding' })).toHaveFocus();
    const research = screen.getByText('Research details');
    await user.click(research);
    screen.getByRole('button', { name: 'Copy the full record ID' }).focus();
    await user.tab();
    expect(nestedSummary).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Copy link to this finding' })).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
  });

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
