import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { StageUnknown } from './StageUnknown';

const QUESTIONS = ['First question?', 'Second question?', 'Third question?', 'Fourth question?'];

describe('StageUnknown', () => {
  it('states the gap as the large line, with its kicker above it', () => {
    render(
      <StageUnknown
        kicker="Factory unconfirmed"
        statement="Maker is unconfirmed in the reviewed sources."
        note="Company locations do not identify the factory for this part."
        questions={[]}
      />,
    );
    expect(screen.getByText('Factory unconfirmed')).toBeInTheDocument();
    expect(screen.getByText('Maker is unconfirmed in the reviewed sources.')).toBeInTheDocument();
    expect(
      screen.getByText('Company locations do not identify the factory for this part.'),
    ).toBeInTheDocument();
    expect(screen.getByText('No open question is filed under this part.')).toBeInTheDocument();
  });

  it('lists three open questions as a ruled list, and opens the rest from one button', async () => {
    render(<StageUnknown kicker="k" statement="s" note="n" questions={QUESTIONS} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    const toggle = screen.getByRole('button', { name: 'Show all 4 open questions' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.setup().click(toggle);
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Show fewer' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('offers no button when every question is already shown', () => {
    render(<StageUnknown kicker="k" statement="s" note="n" questions={QUESTIONS.slice(0, 2)} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
