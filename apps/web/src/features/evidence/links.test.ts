import { describe, expect, it } from 'vitest';

import { safeHref } from './links';

describe('safeHref', () => {
  it('returns the normalised http and https URL, so the href written is the one checked', () => {
    expect(safeHref('https://example.test/test-bike')).toBe('https://example.test/test-bike');
    expect(safeHref('http://example.test')).toBe('http://example.test/');
  });

  it('rejects null, empty, invalid and non-web schemes', () => {
    expect(safeHref(null)).toBeNull();
    expect(safeHref(undefined)).toBeNull();
    expect(safeHref('')).toBeNull();
    expect(safeHref('not a url')).toBeNull();
    expect(safeHref('javascript:alert(1)')).toBeNull();
  });
});
