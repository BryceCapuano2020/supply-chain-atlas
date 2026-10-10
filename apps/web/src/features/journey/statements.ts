import type { ClaimStatus, Tier } from '../../contract/types';

/** Longest statement the caption shows. Anything longer is cut to a full sentence or left out. */
export const CAPTION_MAX_CHARS = 180;

/** One complete line for the caption, with the tier of the claim it came from. */
export interface CaptionLine {
  text: string;
  /** The claim's tier, or null for a line that is not a claim (an open question or a note). */
  tier: Tier | null;
  /** The claim's status, shown beside the tier when it is not a documented fact. */
  status?: ClaimStatus | undefined;
  /** A generated sentence about candidate sites (E1), tagged as a company site. */
  site?: boolean | undefined;
}

function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * The text as a reader should see it, or null. A statement within the limit is shown whole.
 * A longer one is shown only as its first sentence, and only when that sentence ends in a full
 * stop inside the limit. Nothing is ever cut mid-sentence.
 */
export function completeStatement(text: string, maxChars = CAPTION_MAX_CHARS): string | null {
  const whole = collapse(text);
  if (whole === '') {
    return null;
  }
  if (whole.length <= maxChars) {
    return whole;
  }
  const first = /^.+?\.(?=\s|$)/.exec(whole)?.[0];
  if (first !== undefined && first.length <= maxChars) {
    return first;
  }
  return null;
}

/**
 * Whole sentences from a longer text, while they fit in `maxChars`. Null when the first sentence
 * does not fit. Nothing is cut mid-sentence.
 */
export function completeSentences(text: string, maxChars = CAPTION_MAX_CHARS): string | null {
  const sentences = collapse(text).match(/[^.]+\.(?=\s|$)/g) ?? [];
  let result = '';
  for (const sentence of sentences) {
    const candidate = `${result} ${sentence.trim()}`.trim();
    if (candidate.length > maxChars) {
      break;
    }
    result = candidate;
  }
  return result !== '' ? result : completeStatement(text, maxChars);
}

/** The most text the caption shows, across all its lines: about three lines of the text column. */
export const CAPTION_BUDGET_CHARS = 240;

/**
 * Up to `max` caption lines from a step's claims, within `budget` characters in all. Cited
 * statements come before probable ones, then the shorter statements win. A line is only added
 * while the total stays within the budget, so the caption never runs past its band. A single
 * statement always fits, because each one is already within the limit. Duplicates are dropped.
 */
export function captionLines(
  claims: readonly { statement: string; tier: Tier; status?: ClaimStatus }[],
  max = 2,
  budget = CAPTION_BUDGET_CHARS,
): CaptionLine[] {
  const seen = new Set<string>();
  const eligible: CaptionLine[] = [];
  for (const claim of claims) {
    const text = completeStatement(claim.statement);
    if (text === null || seen.has(text)) {
      continue;
    }
    seen.add(text);
    eligible.push({ text, tier: claim.tier, status: claim.status });
  }
  eligible.sort(
    (a, b) =>
      Number(a.tier === 'probable') - Number(b.tier === 'probable') ||
      a.text.length - b.text.length ||
      (a.text < b.text ? -1 : a.text > b.text ? 1 : 0),
  );
  const chosen: CaptionLine[] = [];
  let used = 0;
  for (const line of eligible) {
    if (chosen.length >= max) {
      break;
    }
    if (chosen.length > 0 && used + line.text.length > budget) {
      continue;
    }
    chosen.push(line);
    used += line.text.length;
  }
  return chosen;
}

/** "1 part" or "16 parts". Counts are always written as digits, so a reader can check them. */
export function countOf(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
