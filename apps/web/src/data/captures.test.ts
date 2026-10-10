import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';
import { makeBundle, makeClaim, must } from '../test/helpers';

import { isUnverifiedSnapshot, unverifiedCitationCount, unverifiedCountSentence } from './captures';
import { indexBundle } from './resolve';

import type { Snapshot } from '../contract/types';

function snapshot(id: string, captureMethod: string): Snapshot {
  return {
    id,
    source_id: 'src-brand',
    original_url: 'https://example.test/page',
    capture_method: captureMethod,
    retrieved_at: '2026-01-01T00:00:00Z',
    content: 'content',
    sha256: 'a'.repeat(64),
  };
}

describe('isUnverifiedSnapshot', () => {
  it('is true for a capture method ending in _unverified', () => {
    expect(isUnverifiedSnapshot(snapshot('s', 'web_extraction_unverified'))).toBe(true);
  });

  it('is false for a verified method, for a method that only mentions the word, and for no snapshot', () => {
    expect(isUnverifiedSnapshot(snapshot('s', 'direct_http_capture'))).toBe(false);
    expect(isUnverifiedSnapshot(snapshot('s', 'unverified_import'))).toBe(false);
    expect(isUnverifiedSnapshot(undefined)).toBe(false);
  });
});

describe('unverifiedCitationCount', () => {
  it('counts each citation whose snapshot is unverified, across the claims given', () => {
    const bundle = makeBundle({
      snapshots: [
        ...testBikeBundle.snapshots,
        snapshot('snap-unverified', 'web_extraction_unverified'),
      ],
      claims: [
        ...testBikeBundle.claims,
        makeClaim({
          id: 'c-two',
          citations: [
            { source_id: 'src-brand', snapshot_id: 'snap-unverified', locator: 'a', quote: 'one' },
            { source_id: 'src-brand', snapshot_id: 'snap-brand', locator: 'b', quote: 'two' },
            {
              source_id: 'src-brand',
              snapshot_id: 'snap-unverified',
              locator: 'c',
              quote: 'three',
            },
          ],
        }),
      ],
    });
    const snapshots = indexBundle(bundle).snapshots;
    expect(unverifiedCitationCount(bundle.claims, snapshots)).toBe(2);
    expect(unverifiedCitationCount([must(bundle.claims[0], 'a claim')], snapshots)).toBe(0);
  });

  it('is zero when no snapshot is unverified', () => {
    const snapshots = indexBundle(testBikeBundle).snapshots;
    expect(unverifiedCitationCount(testBikeBundle.claims, snapshots)).toBe(0);
  });
});

describe('unverifiedCountSentence', () => {
  it('writes the count in words with the right plural', () => {
    expect(unverifiedCountSentence(1)).toBe('1 quote could not be checked again');
    expect(unverifiedCountSentence(5)).toBe('5 quotes could not be checked again');
  });
});
