import { describe, expect, it } from 'vitest';
import type { BundleNode, Claim } from '../../contract/types';
import { testBikeBundle } from '../../test/fixtures/bundle';
import {
  chainClaimIds,
  countTiers,
  headlineClaim,
  indexEvidence,
  padNumber,
  partitionByTier,
  resolveClaims,
  safeHref,
  shortHash,
  stepTier,
  stepsForNode,
} from './model';
import { fixtureClaim, makeBundle, makeClaim, makeStep } from './test-helpers';

describe('resolveClaims', () => {
  it('keeps order, drops unknown ids and duplicates', () => {
    const index = indexEvidence(testBikeBundle);
    const ids = ['c-frame-ship', 'missing', 'c-frame-spec', 'c-frame-ship'];
    expect(resolveClaims(ids, index.claims).map((claim) => claim.id)).toEqual([
      'c-frame-ship',
      'c-frame-spec',
    ]);
  });
});

describe('countTiers and partitionByTier', () => {
  it('counts cited and probable claims', () => {
    const claims = [fixtureClaim('c-frame-spec'), fixtureClaim('c-material-industry')];
    expect(countTiers(claims)).toEqual({ cited: 1, probable: 1 });
    expect(countTiers([])).toEqual({ cited: 0, probable: 0 });
  });

  it('splits claims into tiers and keeps their order', () => {
    const claims = [
      fixtureClaim('c-material-industry'),
      fixtureClaim('c-frame-spec'),
      fixtureClaim('c-wheel-industry'),
    ];
    const groups = partitionByTier(claims);
    expect(groups.cited.map((claim) => claim.id)).toEqual(['c-frame-spec']);
    expect(groups.probable.map((claim) => claim.id)).toEqual([
      'c-material-industry',
      'c-wheel-industry',
    ]);
  });
});

describe('chainClaimIds', () => {
  it('collects the node claims, upstream claims and links inside the chain, once each', () => {
    expect(chainClaimIds(testBikeBundle, 'frame')).toEqual([
      'c-frame-spec',
      'c-frame-ship',
      'c-frame-plant',
      'c-material-industry',
    ]);
  });

  it('returns only the node claims when nothing feeds it', () => {
    expect(chainClaimIds(testBikeBundle, 'wheelset')).toEqual(['c-wheel-industry']);
  });
});

describe('headlineClaim', () => {
  const node = (claimIds: string[]): BundleNode => ({
    id: 'part',
    label: 'Part',
    kind: 'component',
    category: 'part',
    chain_tier: 1,
    claim_ids: claimIds,
  });

  it('prefers a model predicate over a material one', () => {
    const claims = indexEvidence(
      makeBundle({
        claims: [
          makeClaim({ id: 'a', predicate: 'material', value: 'Steel' }),
          makeClaim({ id: 'b', predicate: 'listed_model', value: 'Model X' }),
        ],
      }),
    ).claims;
    expect(headlineClaim(node(['a', 'b']), claims)?.value).toBe('Model X');
  });

  it('falls back to the first resolvable claim when no preferred predicate exists', () => {
    const claims = indexEvidence(testBikeBundle).claims;
    expect(headlineClaim(node(['missing', 'c-wheel-industry']), claims)?.id).toBe(
      'c-wheel-industry',
    );
  });

  it('returns undefined when no claim resolves', () => {
    expect(headlineClaim(node(['missing']), new Map<string, Claim>())).toBeUndefined();
  });
});

describe('stepTier', () => {
  it('is cited when every claim is cited', () => {
    expect(stepTier([fixtureClaim('c-frame-plant')])).toBe('cited');
  });

  it('is probable when any claim is probable', () => {
    expect(stepTier([fixtureClaim('c-frame-plant'), fixtureClaim('c-material-industry')])).toBe(
      'probable',
    );
  });

  it('is probable when no claim resolves, so nothing shows as cited without evidence', () => {
    expect(stepTier([])).toBe('probable');
  });
});

describe('stepsForNode', () => {
  it('returns the steps of one node sorted by order', () => {
    const bundle = makeBundle({
      processes: [
        makeStep({ id: 'late', node_id: 'frame', order: 3 }),
        makeStep({ id: 'other', node_id: 'wheelset', order: 1 }),
        makeStep({ id: 'early', node_id: 'frame', order: 1 }),
      ],
    });
    expect(stepsForNode(bundle, 'frame').map((step) => step.id)).toEqual(['early', 'late']);
  });
});

describe('safeHref', () => {
  it('accepts http and https links', () => {
    expect(safeHref('https://example.test/test-bike')).toBe('https://example.test/test-bike');
    expect(safeHref('http://example.test/')).toBe('http://example.test/');
  });

  it('rejects null, empty, invalid and non-web schemes', () => {
    expect(safeHref(null)).toBeNull();
    expect(safeHref(undefined)).toBeNull();
    expect(safeHref('')).toBeNull();
    expect(safeHref('not a url')).toBeNull();
    expect(safeHref('javascript:alert(1)')).toBeNull();
  });
});

describe('small formatters', () => {
  it('shortens a sha256 to 12 characters with an ellipsis', () => {
    expect(shortHash(testBikeBundle.snapshots[0]?.sha256 ?? '')).toBe('3b4c90949896…');
  });

  it('pads numbers to two digits', () => {
    expect(padNumber(1)).toBe('01');
    expect(padNumber(12)).toBe('12');
  });
});
