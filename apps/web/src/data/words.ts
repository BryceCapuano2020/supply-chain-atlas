/** Counts as words, for prose and labels. A site count under ten is a word; the figure is used from ten up. */

const UNITS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/**
 * A count as words, capitalised for the start of a sentence: "Four", "Twenty-three". Counts of 100 and
 * over are figures. Words are for prose; a figure is used where a reader will check a number.
 */
export function countWords(count: number, capitalise = true): string {
  let text: string;
  if (!Number.isInteger(count) || count < 0 || count >= 100) {
    text = String(count);
  } else if (count < UNITS.length) {
    text = UNITS[count] ?? String(count);
  } else {
    const tens = TENS[Math.floor(count / 10)] ?? '';
    const unit = count % 10;
    text = unit === 0 ? tens : `${tens}-${UNITS[unit] ?? ''}`;
  }
  return capitalise ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

/** A count of sites in prose: "One" or "Eight" under ten, and the figure from ten up ("12"). */
export function siteCountWords(count: number, capitalise = true): string {
  const text =
    Number.isInteger(count) && count >= 0 && count < 10 ? countWords(count, false) : String(count);
  return capitalise ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}
