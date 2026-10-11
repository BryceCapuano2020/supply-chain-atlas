import { describe, expect, it } from 'vitest';

import { readFindingLink } from './useFindingLink';

describe('finding link validation', () => {
  it('restores a known part and claim while rejecting unknown identifiers', () => {
    expect(readFindingLink('?part=fork&claim=spec', ['fork'], ['spec'])).toEqual({
      part: 'fork',
      claim: 'spec',
    });
    expect(readFindingLink('?part=unknown&claim=outside', ['fork'], ['spec'])).toEqual({
      part: null,
      claim: null,
    });
  });
});
