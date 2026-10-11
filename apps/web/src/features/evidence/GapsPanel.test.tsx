import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';
import { makeBundle } from '../../test/helpers';

import { GapsPanel } from './GapsPanel';

describe('GapsPanel', () => {
  it('lists every open question under the heading, with the count', () => {
    render(<GapsPanel bundle={testBikeBundle} />);
    expect(
      screen.getByRole('heading', { level: 2, name: 'Open questions: all parts' }),
    ).toBeInTheDocument();
    expect(screen.getByText('1 open question')).toBeInTheDocument();
    // Grouped by part and collapsed until the reader opens the group.
    expect(screen.getByText('Rim supplier not named')).not.toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /Wheelset/ }));
    const item = screen
      .getByRole('heading', { level: 4, name: 'Rim supplier not named' })
      .closest('li');
    expect(item).not.toBeNull();
    expect(
      within(item as HTMLElement).getByText('No source in this fixture names the rim supplier.'),
    ).toBeInTheDocument();
    expect(within(item as HTMLElement).getByText('Parts: Wheelset')).toBeInTheDocument();
  });

  it('pluralises the count', () => {
    const bundle = makeBundle({
      gaps: [
        ...testBikeBundle.gaps,
        { id: 'gap-two', title: 'Second gap', description: 'Something else.', node_ids: [] },
      ],
    });
    render(<GapsPanel bundle={bundle} />);
    expect(screen.getByText('2 open questions')).toBeInTheDocument();
  });

  it('shows only the gaps for one part', () => {
    render(<GapsPanel bundle={testBikeBundle} nodeId="wheelset" />);
    expect(
      screen.getByRole('heading', { level: 4, name: 'Rim supplier not named' }),
    ).toBeInTheDocument();
    expect(screen.getByText('1 open question')).toBeInTheDocument();
    expect(screen.queryByText(/Parts:/)).not.toBeInTheDocument();
  });

  it('shows the part empty state when a part has no open questions', () => {
    render(<GapsPanel bundle={testBikeBundle} nodeId="frame" />);
    expect(screen.getByText('No open questions recorded for this part.')).toBeInTheDocument();
    expect(screen.getByText('0 open questions')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 4 })).not.toBeInTheDocument();
  });

  it('shows the general empty state when nothing is open at all', () => {
    render(<GapsPanel bundle={makeBundle({ gaps: [] })} />);
    expect(screen.getByText('No open questions recorded.')).toBeInTheDocument();
    expect(screen.getByText('0 open questions')).toBeInTheDocument();
  });

  it('treats a null node id the same as no node', () => {
    render(<GapsPanel bundle={testBikeBundle} nodeId={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Wheelset/ }));
    expect(
      screen.getByRole('heading', { level: 4, name: 'Rim supplier not named' }),
    ).toBeInTheDocument();
  });

  it('keeps the unique study total while part groups use each part’s related-question list', () => {
    const bundle = makeBundle({
      gaps: [
        {
          id: 'shared-components',
          title: 'Component-specific evidence is incomplete',
          description: 'The shared listing does not settle both parts.',
          node_ids: ['frame', 'wheelset'],
        },
      ],
    });
    render(<GapsPanel bundle={bundle} />);
    expect(screen.getByText('1 open question')).toBeInTheDocument();
    expect(screen.getByText(/total counts each question once/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Across the study/ })).toHaveTextContent('1');
    expect(screen.getByRole('button', { name: /Frame/ })).toHaveTextContent('0');
  });
});
