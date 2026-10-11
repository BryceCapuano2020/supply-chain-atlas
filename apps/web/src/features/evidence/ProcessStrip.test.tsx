import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';
import { makeBundle, makeStep, must } from '../../test/helpers';

import { ProcessStrip } from './ProcessStrip';

import type { Bundle } from '../../contract/types';

function renderStrip(bundle: Bundle, nodeId = 'frame') {
  const onOpenEvidence = vi.fn<(claimIds: string[], title: string) => void>();
  const view = render(
    <ProcessStrip bundle={bundle} nodeId={nodeId} onOpenEvidence={onOpenEvidence} />,
  );
  return { ...view, onOpenEvidence };
}

function stepItems(): HTMLElement[] {
  return screen.getAllByRole('listitem');
}

describe('ProcessStrip', () => {
  it('renders nothing when the part has no steps', () => {
    const { container } = renderStrip(testBikeBundle, 'wheelset');
    expect(container).toBeEmptyDOMElement();
  });

  it('lists the steps of a part under a heading', () => {
    renderStrip(testBikeBundle);
    expect(
      screen.getByRole('heading', { level: 3, name: 'Manufacturing evidence' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 4, name: 'Frame welding' })).toBeInTheDocument();
    expect(screen.getByText('Frame tubes are welded at the frame plant.')).toBeInTheDocument();
  });

  it('orders the steps by their order value, not their position in the bundle', () => {
    const bundle = makeBundle({
      processes: [
        makeStep({ id: 'joining', order: 2, title: 'Tube joining', claim_ids: ['c-frame-spec'] }),
        makeStep({ id: 'cutting', order: 1, title: 'Tube cutting', claim_ids: ['c-frame-spec'] }),
      ],
    });
    renderStrip(bundle);
    const [first, second] = stepItems();
    expect(first).toHaveTextContent(/^01Tube cutting/);
    expect(second).toHaveTextContent(/^02Tube joining/);
  });

  it('shows the place label when the step has a place', () => {
    renderStrip(testBikeBundle);
    const item = must(stepItems()[0], 'the first step');
    expect(within(item).getByText('Test Frame Plant', { exact: false })).toBeInTheDocument();
  });

  it('omits the place when the step has none', () => {
    const bundle = makeBundle({
      processes: [makeStep({ id: 'no-place', title: 'Design review', place_id: null })],
    });
    renderStrip(bundle);
    expect(screen.queryByText('Place')).not.toBeInTheDocument();
  });

  it('marks a step cited when all of its claims are cited', () => {
    renderStrip(testBikeBundle);
    expect(within(must(stepItems()[0], 'a step')).getByText('Cited')).toBeInTheDocument();
  });

  it('marks a step probable when any of its claims is probable', () => {
    const bundle = makeBundle({
      processes: [
        makeStep({
          id: 'mixed',
          title: 'Mixed step',
          claim_ids: ['c-frame-spec', 'c-material-industry'],
        }),
      ],
    });
    renderStrip(bundle);
    const item = must(stepItems()[0], 'a step');
    expect(within(item).getByText('Context')).toBeInTheDocument();
    expect(within(item).queryByText('Cited')).not.toBeInTheDocument();
  });

  it('marks a step probable when none of its claims resolve', () => {
    const bundle = makeBundle({
      processes: [makeStep({ id: 'orphan', title: 'Orphan step', claim_ids: ['missing'] })],
    });
    renderStrip(bundle);
    expect(within(must(stepItems()[0], 'a step')).getByText('Context')).toBeInTheDocument();
  });

  it('opens the evidence for a step with its claims and title', async () => {
    const user = userEvent.setup();
    const { onOpenEvidence } = renderStrip(testBikeBundle);
    await user.click(screen.getByRole('button', { name: 'View evidence: the step Frame welding' }));
    expect(onOpenEvidence).toHaveBeenCalledWith(['c-frame-plant'], 'Frame welding');
  });
});
