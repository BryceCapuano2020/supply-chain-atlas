import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TierBadge } from './TierBadge';
import { TierLegend } from './TierLegend';

describe('TierBadge', () => {
  it('labels a cited line with the word Cited and a solid rule', () => {
    const { container } = render(<TierBadge tier="cited" />);
    expect(screen.getByText('Cited')).toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute('data-tier', 'cited');
  });

  it('labels a probable line with the word Probable and a dashed rule', () => {
    const { container } = render(<TierBadge tier="probable" />);
    expect(screen.getByText('Probable')).toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute('data-tier', 'probable');
  });

  it('hides the decorative rule from assistive technology', () => {
    const { container } = render(<TierBadge tier="probable" />);
    const rule = container.querySelector('[aria-hidden="true"]');
    expect(rule).not.toBeNull();
    expect(rule).toHaveAttribute('data-tier', 'probable');
  });
});

describe('TierLegend', () => {
  it('explains the four marks in one sentence each', () => {
    render(<TierLegend />);
    expect(screen.getByText('Cited:')).toBeInTheDocument();
    expect(screen.getByText(/a source says this about this product\./)).toBeInTheDocument();
    expect(screen.getByText('Probable:')).toBeInTheDocument();
    expect(
      screen.getByText(/typical for the industry, not confirmed for this product\./),
    ).toBeInTheDocument();
    expect(screen.getByText('Company site:')).toBeInTheDocument();
    expect(screen.getByText('Possible path:')).toBeInTheDocument();
    expect(
      screen.getByText(/not a recorded shipment; drawn to show distance\./),
    ).toBeInTheDocument();
  });

  it('is a named region and keeps the wording product-neutral', () => {
    render(<TierLegend />);
    const region = screen.getByRole('region', { name: 'How to read the marks' });
    expect(region).toHaveTextContent(/this product/);
    expect(region).not.toHaveTextContent(/bike/i);
  });
});
