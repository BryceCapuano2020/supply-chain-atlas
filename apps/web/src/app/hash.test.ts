import { describe, expect, it } from 'vitest';

import { isRecordMode, readStepHash, stepHash } from './hash';

const STEPS = ['intro', 'explode', 'part-frame', 'materials-frame', 'overview'];

describe('stepHash', () => {
  it('names a step in the URL hash', () => {
    expect(stepHash('part-frame')).toBe('#step=part-frame');
  });

  it('encodes characters that would break the hash', () => {
    expect(stepHash('a b&c')).toBe('#step=a%20b%26c');
  });
});

describe('readStepHash', () => {
  it('reads a known step, with or without the leading #', () => {
    expect(readStepHash('#step=materials-frame', STEPS)).toBe('materials-frame');
    expect(readStepHash('step=overview', STEPS)).toBe('overview');
  });

  it('returns null for an unknown step, a missing key or an empty hash', () => {
    expect(readStepHash('#step=nope', STEPS)).toBeNull();
    expect(readStepHash('#part=frame', STEPS)).toBeNull();
    expect(readStepHash('', STEPS)).toBeNull();
  });

  it('round-trips with stepHash', () => {
    for (const id of STEPS) {
      expect(readStepHash(stepHash(id), STEPS)).toBe(id);
    }
  });
});

describe('isRecordMode', () => {
  it('is on only for record=1', () => {
    expect(isRecordMode('?record=1')).toBe(true);
    expect(isRecordMode('?record=0')).toBe(false);
    expect(isRecordMode('?product=x')).toBe(false);
    expect(isRecordMode('')).toBe(false);
  });
});
