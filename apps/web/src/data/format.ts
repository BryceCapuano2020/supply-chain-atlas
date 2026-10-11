const UTC_DAY = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const UTC_TIME = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  hour: 'numeric',
  minute: '2-digit',
});

const KM = new Intl.NumberFormat('en-US');

/** A bundle date (`2026-01-15`) as a day in UTC, for example `Jan 15, 2026`. Unreadable input is returned as it is. */
export function formatDay(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : UTC_DAY.format(date);
}

/** Formats a bundle date or timestamp (`2026-10-10T03:17:03Z`) in UTC, as `Oct 10, 2026, 3:17 AM UTC`. */
export function formatUtc(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  const day = UTC_DAY.format(date);
  return value.includes('T') ? `${day}, ${UTC_TIME.format(date)} UTC` : `${day} UTC`;
}

/**
 * A straight-line distance in kilometres, to the nearest 100 km and always called "about": "about 8,700 km".
 * The distances come from schematic coordinates, so a finer figure would claim a precision they lack.
 */
export function formatKm(km: number): string {
  const rounded = roundKm(km);
  return rounded === 0 ? 'under 100 km' : `about ${KM.format(rounded)} km`;
}

/** Nearest 100 km. */
export function roundKm(km: number): number {
  return Math.round(km / 100) * 100;
}

/** A range of distances, "about 8,700–9,100 km", or one distance when the two round alike. */
export function formatKmRange(low: number, high: number): string {
  const [a, b] = [roundKm(low), roundKm(high)];
  return a === b ? formatKm(a) : `about ${KM.format(a)}–${KM.format(b)} km`;
}

/** Two-digit number for a list index: `3` becomes `03`. */
export function padNumber(value: number): string {
  return String(value).padStart(2, '0');
}

/** The first twelve characters of a hash, with an ellipsis. */
export function shortHash(sha256: string): string {
  return `${sha256.slice(0, 12)}…`;
}

/** The catalogue's label for an item number: "Field note 001". Numbers are positive integers. */
export function catalogNumberLabel(number: number): string {
  if (!Number.isInteger(number) || number < 1) {
    throw new RangeError(`Catalog numbers are positive integers, got ${number}`);
  }
  return `Field note ${String(number).padStart(3, '0')}`;
}
