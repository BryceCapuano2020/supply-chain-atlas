import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { ErrorBoundary } from './ErrorBoundary';

function Broken(): never {
  throw new Error('render failed in a feature');
}

describe('ErrorBoundary', () => {
  let consoleError: MockInstance<typeof console.error>;

  const swallowUncaught = (event: ErrorEvent) => event.preventDefault();

  beforeEach(() => {
    // React and the boundary both log caught render errors; keep the test output quiet. jsdom
    // also reports the thrown error as uncaught, which this listener cancels.
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    window.addEventListener('error', swallowUncaught);
  });

  afterEach(() => {
    window.removeEventListener('error', swallowUncaught);
    consoleError.mockRestore();
  });

  it('renders its children when nothing throws', () => {
    render(
      <ErrorBoundary>
        <p>Working page</p>
      </ErrorBoundary>,
    );

    expect(screen.getByText('Working page')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows an alert panel instead of the crashed subtree', () => {
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('This page could not be shown.');
    expect(screen.getByRole('button', { name: 'Reload the page' })).toBeInTheDocument();
  });

  it('does not show the error message or a stack to the reader', () => {
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );

    expect(screen.queryByText(/render failed in a feature/)).not.toBeInTheDocument();
  });

  it('logs the error and its component stack to the console', () => {
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );

    const logged = consoleError.mock.calls.some(
      (call: unknown[]) =>
        call[0] === 'Render error caught by ErrorBoundary' && call[1] instanceof Error,
    );
    expect(logged).toBe(true);
  });

  it('calls onReload when the reload button is pressed', async () => {
    const user = userEvent.setup();
    const onReload = vi.fn();
    render(
      <ErrorBoundary onReload={onReload}>
        <Broken />
      </ErrorBoundary>,
    );

    await user.click(screen.getByRole('button', { name: 'Reload the page' }));
    expect(onReload).toHaveBeenCalledTimes(1);
  });
});
