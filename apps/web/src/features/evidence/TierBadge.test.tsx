import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TierBadge } from './TierBadge';

describe('TierBadge', () => {
  it('labels a cited line with the word Cited and a solid rule', () => {
    const { container } = render(<TierBadge tier="cited" />);
    expect(screen.getByText('Cited')).toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute('data-tier', 'cited');
  });

  it('labels contextual evidence with the word Context and a dashed rule', () => {
    const { container } = render(<TierBadge tier="probable" />);
    expect(screen.getByText('Context')).toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute('data-tier', 'probable');
  });

  it('hides the decorative rule from assistive technology', () => {
    const { container } = render(<TierBadge tier="probable" />);
    const rule = container.querySelector('[aria-hidden="true"]');
    expect(rule).not.toBeNull();
    expect(rule).toHaveAttribute('data-tier', 'probable');
  });
});
