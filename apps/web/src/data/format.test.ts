import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';

import { formatDay, formatKm, formatUtc, padNumber, shortHash } from './format';

describe('formatDay', () => {
  it('formats a date or a timestamp as a UTC day', () => {
    expect(formatDay('2026-01-15')).toBe('15 Jan 2026');
    expect(formatDay('2026-10-10T23:30:00+02:00')).toBe('10 Oct 2026');
  });

  it('returns unparseable input unchanged', () => {
    expect(formatDay('not a date')).toBe('not a date');
  });
});

describe('formatUtc', () => {
  it('formats a date-only value', () => {
    expect(formatUtc('2026-01-15')).toBe('15 Jan 2026 UTC');
  });

  it('formats a UTC timestamp with its time', () => {
    expect(formatUtc('2026-10-10T03:17:03Z')).toBe('10 Oct 2026, 03:17 UTC');
  });

  it('converts an offset timestamp to UTC', () => {
    expect(formatUtc('2026-10-10T05:17:03+02:00')).toBe('10 Oct 2026, 03:17 UTC');
  });

  it('returns unparseable input unchanged', () => {
    expect(formatUtc('yesterday')).toBe('yesterday');
  });
});

describe('formatKm', () => {
  it('writes kilometres with separators and a unit', () => {
    expect(formatKm(8650.4)).toBe('8,650 km');
    expect(formatKm(42)).toBe('42 km');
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
