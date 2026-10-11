import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';

import { catalogNumberLabel, formatDay, formatKm, formatUtc, padNumber, shortHash } from './format';

describe('formatDay', () => {
  it('formats a date or a timestamp as a UTC day', () => {
    expect(formatDay('2026-01-15')).toBe('Jan 15, 2026');
    expect(formatDay('2026-10-10T23:30:00+02:00')).toBe('Oct 10, 2026');
  });

  it('returns unparseable input unchanged', () => {
    expect(formatDay('not a date')).toBe('not a date');
  });
});

describe('formatUtc', () => {
  it('formats a date-only value', () => {
    expect(formatUtc('2026-01-15')).toBe('Jan 15, 2026 UTC');
  });

  it('formats a UTC timestamp with its time', () => {
    expect(formatUtc('2026-10-10T03:17:03Z')).toBe('Oct 10, 2026, 3:17 AM UTC');
  });

  it('converts an offset timestamp to UTC', () => {
    expect(formatUtc('2026-10-10T05:17:03+02:00')).toBe('Oct 10, 2026, 3:17 AM UTC');
  });

  it('returns unparseable input unchanged', () => {
    expect(formatUtc('yesterday')).toBe('yesterday');
  });
});

describe('formatKm', () => {
  it('writes kilometres with separators and a unit', () => {
    expect(formatKm(8650.4)).toBe('about 8,700 km');
    expect(formatKm(8649.9)).toBe('about 8,600 km');
    expect(formatKm(42)).toBe('under 100 km');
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

describe('catalogNumberLabel', () => {
  it('labels an item number as a field note, padded to three digits', () => {
    expect(catalogNumberLabel(1)).toBe('Field note 001');
    expect(catalogNumberLabel(42)).toBe('Field note 042');
    expect(catalogNumberLabel(1000)).toBe('Field note 1000');
  });

  it.each([0, -1, 1.5, Number.NaN])('refuses %s, which is not a catalog number', (value) => {
    expect(() => catalogNumberLabel(value)).toThrow(RangeError);
  });
});
