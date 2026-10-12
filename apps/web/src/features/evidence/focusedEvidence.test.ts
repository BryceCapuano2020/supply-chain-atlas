import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';

import { selectFocusedEvidence } from './focusedEvidence';

describe('selectFocusedEvidence', () => {
  it('keeps only matching subject, predicate and scope claims from the supplied topic', () => {
    expect(
      selectFocusedEvidence(testBikeBundle, {
        claimIds: ['c-frame-spec', 'c-frame-ship', 'c-material-industry'],
        subjectId: 'frame',
        predicate: 'material',
        scope: 'published_build',
      }),
    ).toEqual(['c-frame-spec']);
  });

  it('preserves an explicitly supplied topical finding if refinements would otherwise hide it', () => {
    expect(
      selectFocusedEvidence(testBikeBundle, {
        claimIds: ['c-frame-spec', 'c-frame-ship'],
        subjectId: 'frame',
        predicate: 'unknown_predicate',
      }),
    ).toEqual(['c-frame-spec', 'c-frame-ship']);
  });

  it('does not add broader part evidence to the focused result', () => {
    expect(
      selectFocusedEvidence(testBikeBundle, {
        claimIds: ['c-frame-spec'],
        allClaimIds: ['c-frame-spec', 'c-frame-ship', 'c-material-industry'],
        subjectId: 'frame',
      }),
    ).toEqual(['c-frame-spec']);
  });
});
