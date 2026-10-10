import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { testBikeBundle } from './test/fixtures/bundle';

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input;
  }
  return input instanceof URL ? input.href : input.url;
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

const indexEntry = {
  id: testBikeBundle.id,
  title: testBikeBundle.title,
  subtitle: testBikeBundle.subtitle,
};

describe('App', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = requestUrl(input);
        if (url.endsWith('/products/index.json')) {
          return Promise.resolve(jsonResponse([indexEntry]));
        }
        if (url.endsWith(`/products/${testBikeBundle.id}/bundle.json`)) {
          return Promise.resolve(jsonResponse(testBikeBundle));
        }
        return Promise.resolve(new Response('missing', { status: 404 }));
      }),
    );
  });

  it('shows the wordmark, then the loaded product summary', async () => {
    render(<App />);

    expect(screen.getByRole('banner')).toHaveTextContent('Supply Chain Atlas');
    expect(screen.getByRole('status')).toHaveTextContent('Opening the atlas');

    expect(await screen.findByRole('heading', { level: 1, name: 'Test Bike' })).toBeInTheDocument();
    expect(screen.getByText(testBikeBundle.subtitle)).toBeInTheDocument();
    expect(screen.getByText(testBikeBundle.product_scope)).toBeInTheDocument();
    expect(screen.getByText('Cited claims').closest('div')).toHaveTextContent('5');
    expect(screen.getByText('Probable claims').closest('div')).toHaveTextContent('2');
  });

  it('shows a clear error when the product index is missing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('missing', { status: 404 }))),
    );

    render(<App />);

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('The product data was not found.')).toBeInTheDocument();
    expect(within(alert).getByText(/products\/index\.json/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  });
});
