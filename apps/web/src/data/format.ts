const UTC_DAY = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const UTC_TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const KM = new Intl.NumberFormat('en-US');

/** A bundle date (`2026-01-15`) as a day in UTC, for example `15 Jan 2026`. Unreadable input is returned as it is. */
export function formatDay(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : UTC_DAY.format(date);
}

/** Formats a bundle date or timestamp (`2026-10-10T03:17:03Z`) in UTC, with the time when there is one. */
export function formatUtc(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  const day = UTC_DAY.format(date);
  return value.includes('T') ? `${day}, ${UTC_TIME.format(date)} UTC` : `${day} UTC`;
}

/** "8,650 km": the number in kilometres with thousands separators. */
export function formatKm(km: number): string {
  return `${KM.format(Math.round(km))} km`;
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
