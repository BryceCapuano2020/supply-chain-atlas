import { describe, expect, it } from 'vitest';
import { standfirstFor } from './standfirst';

describe('standfirstFor', () => {
  it('takes whole sentences while they fit the limit', () => {
    expect(standfirstFor('One short sentence. Two short sentence. Three.', 40)).toBe(
      'One short sentence. Two short sentence.',
    );
  });

  it('returns null when the first sentence cannot fit', () => {
    expect(standfirstFor(`${'x'.repeat(200)}.`, 180)).toBeNull();
  });

  it('keeps the whole scope when it is short', () => {
    expect(standfirstFor('Short scope.')).toBe('Short scope.');
  });
});
