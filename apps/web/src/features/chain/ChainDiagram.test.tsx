import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';
import { testKettleBundle } from '../../test/fixtures/kettle';
import { makeClaim } from '../../test/helpers';

import { ChainDiagram } from './ChainDiagram';

/** The plate of the part at the top of a diagram, by its kind (the chips and materials have their own). */
function partPlate(): HTMLElement {
  const plate = screen.getAllByRole('button').find((button) => button.dataset['kind'] === 'part');
  if (plate === undefined) {
    throw new Error('no part plate');
  }
  return plate;
}

describe('ChainDiagram', () => {
  it('states when no build-linked materials remain while keeping the full context diagram available', () => {
    const process = testKettleBundle.processes.find((step) => step.id === 'ps-coil');
    if (process === undefined) throw new Error('fixture process missing');
    const companyClaim = makeClaim({
      id: 'company-only-coil-process',
      subject_id: 'heating_element',
      scope: 'company_context',
    });
    const bundle = {
      ...testKettleBundle,
      claims: [...testKettleBundle.claims, companyClaim],
      processes: testKettleBundle.processes.map((step) =>
        step.id === process.id ? { ...step, claim_ids: [companyClaim.id] } : step,
      ),
    };

    const { rerender } = render(
      <ChainDiagram
        bundle={bundle}
        nodeId="heating_element"
        onOpenEvidence={vi.fn()}
        readerContext
      />,
    );
    expect(screen.getByRole('note')).toHaveTextContent(
      'No material specification is recorded for this build.',
    );
    expect(screen.queryByRole('button', { name: /Nichrome/ })).not.toBeInTheDocument();

    rerender(<ChainDiagram bundle={bundle} nodeId="heating_element" onOpenEvidence={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Nichrome/ })).toBeInTheDocument();
  });

  it('draws the part and its materials as buttons, named by what they show and described by their kind', () => {
    render(
      <ChainDiagram bundle={testKettleBundle} nodeId="heating_element" onOpenEvidence={vi.fn()} />,
    );
    const part = screen.getByRole('button', { name: /Heating element/ });
    expect(part).toHaveAccessibleDescription(/^Part\./);
    const material = screen.getByRole('button', { name: /Nichrome/ });
    expect(material).toHaveAccessibleDescription(/^Material\./);
  });

  it('reports capture readiness after the diagram has mounted', async () => {
    const onReady = vi.fn();
    render(
      <ChainDiagram
        bundle={testKettleBundle}
        nodeId="heating_element"
        onOpenEvidence={vi.fn()}
        onReady={onReady}
      />,
    );

    await waitFor(() => {
      expect(onReady).toHaveBeenCalledOnce();
      expect(
        screen.getByRole('group', {
          name: 'Materials evidence and manufacturing context for Heating element',
        }),
      ).toBeInTheDocument();
    });
  });

  it('opens the evidence of a plate when it is pressed, with its claims and its label', async () => {
    const onOpen = vi.fn();
    render(<ChainDiagram bundle={testBikeBundle} nodeId="frame" onOpenEvidence={onOpen} />);
    await userEvent.setup().click(partPlate());
    expect(onOpen).toHaveBeenCalledWith(
      expect.arrayContaining(
        testBikeBundle.nodes.find((node) => node.id === 'frame')?.claim_ids ?? [],
      ),
      'Frame',
    );
  });

  it('opens the evidence from the keyboard as well', async () => {
    const onOpen = vi.fn();
    render(<ChainDiagram bundle={testBikeBundle} nodeId="frame" onOpenEvidence={onOpen} />);
    partPlate().focus();
    await userEvent.setup().keyboard('{Enter}');
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('names the tier of a material in words, in its visible text and its description', () => {
    render(
      <ChainDiagram bundle={testKettleBundle} nodeId="heating_element" onOpenEvidence={vi.fn()} />,
    );
    const material = screen.getByRole('button', { name: /Nichrome/ });
    expect(material).toHaveAccessibleDescription(/Material\. (Cited|Context)\./);
  });

  it('draws each manufacturing step as a chip on the rail, named in full, and names the part with its steps', () => {
    render(<ChainDiagram bundle={testBikeBundle} nodeId="frame" onOpenEvidence={vi.fn()} />);
    const plate = partPlate();
    expect(plate).toHaveAccessibleDescription(expect.stringContaining('Steps: 1 '));
    const chips = screen.getAllByRole('button', { name: /^\d+ /, description: /^Step \d+:/ });
    expect(chips.length).toBeGreaterThan(0);
    expect(plate).toHaveAttribute('tabindex', '0');
    expect(chips[0]).toHaveAttribute('tabindex', '-1');
  });

  it('is one tab stop: the arrow keys move between its boxes and chips', async () => {
    const user = userEvent.setup();
    render(<ChainDiagram bundle={testBikeBundle} nodeId="frame" onOpenEvidence={vi.fn()} />);
    const group = screen.getByRole('group', {
      name: /Materials evidence and manufacturing context/,
    });
    const plate = partPlate();
    plate.focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('button', { description: /^Step 1: / })).toHaveFocus();
    const stops = within(group)
      .getAllByRole('button')
      .filter((button) => button.tabIndex === 0);
    expect(stops).toHaveLength(1);
  });

  it('names the whole diagram for a screen reader, with a button for each plate', () => {
    render(
      <ChainDiagram bundle={testKettleBundle} nodeId="heating_element" onOpenEvidence={vi.fn()} />,
    );
    const group = screen.getByRole('group', {
      name: 'Materials evidence and manufacturing context for Heating element',
    });
    expect(within(group).getAllByRole('button').length).toBeGreaterThanOrEqual(2);
  });

  it('draws no maker or company site as a plate of its own', () => {
    render(
      <ChainDiagram bundle={testKettleBundle} nodeId="heating_element" onOpenEvidence={vi.fn()} />,
    );
    expect(
      screen.queryByRole('button', { name: /Test Element Works|company site/i }),
    ).not.toBeInTheDocument();
  });

  it('says no chain is recorded for a node the bundle does not hold', () => {
    render(<ChainDiagram bundle={testBikeBundle} nodeId="nope" onOpenEvidence={vi.fn()} />);
    expect(screen.getByText('No chain is recorded for this part.')).toBeInTheDocument();
  });
});
