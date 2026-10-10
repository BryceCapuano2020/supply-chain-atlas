import { countOf } from './statements';

/**
 * The standfirst of the intro caption: how many parts, places and open questions the bundle
 * holds. Every number comes from the bundle, so the sentence changes with the data.
 */
export function introStandfirst(counts: {
  parts: number;
  places: number;
  openQuestions: number;
}): string {
  return [
    `${countOf(counts.parts, 'part')}.`,
    `${countOf(counts.places, 'place')} we can name.`,
    `${countOf(counts.openQuestions, 'thing', 'things')} no source would tell us.`,
  ].join(' ');
}

/**
 * Sentence for a maker that operates candidate sites. No source says which site made the part, so
 * the sentence says so. The maker's label and the site count come from the bundle.
 */
export function candidateSentence(makerLabel: string, siteCount: number): string {
  if (siteCount === 1) {
    return `${makerLabel} operates 1 site. No source says that it made this part.`;
  }
  return `${makerLabel} operates ${siteCount} sites. No source says which one made this part.`;
}

/**
 * One sentence for all the makers of a part that operate candidate sites (E1). Each maker and
 * its site count come from the bundle. A single maker reads as `candidateSentence`; several are
 * named together, so the caption keeps to one line of candidate sites.
 */
export function partSitesSentence(makers: readonly { label: string; sites: number }[]): string {
  const [only] = makers;
  if (makers.length === 1 && only !== undefined) {
    return candidateSentence(only.label, only.sites);
  }
  const sites = makers.reduce((total, maker) => total + maker.sites, 0);
  const names = makers.map((maker) => maker.label);
  const joined =
    names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : '';
  return `${joined} operate ${countOf(sites, 'site')}. No source says which one made this part.`;
}

/**
 * The overview's lead line, in the spirit of "4 parts traced. 8 sites that might have made them. 23
 * questions no source answers." Each count comes from the bundle.
 */
export function overviewLeadSentence(counts: {
  parts: number;
  sites: number;
  questions: number;
}): string {
  return [
    `${countOf(counts.parts, 'part')} traced.`,
    `${countOf(counts.sites, 'site')} that might have made them.`,
    `${countOf(counts.questions, 'question')} no source answers.`,
  ].join(' ');
}

/** Names in a list, as "A", "A and B", or "A, B and C". Empty for no names. */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) {
    return names[0] ?? '';
  }
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

/** A count in prose: a number under ten in words, from ten on in figures. */
export function countWord(count: number): string {
  return count >= 0 && count < WORDS.length ? (WORDS[count] ?? String(count)) : String(count);
}

/**
 * A label set into a sentence. A name is lower-cased at its first letter, unless it is an acronym or
 * has a capital after its first letter (so "USGS" and "PAN precursor fiber" keep their capitals).
 */
export function prose(label: string): string {
  if (label === label.toUpperCase() || /[A-Z]/.test(label.slice(1))) {
    return label;
  }
  return label.charAt(0).toLowerCase() + label.slice(1);
}

/**
 * The plain summary of what a part is made of, for the "what it is made of" beat: which materials it
 * is made from, and how many manufacturing steps the bundle describes, and how many of those come from
 * industry-level sources. Every name and count comes from the bundle, and the sentence reads as prose.
 * For example: "Made from carbon fiber, stainless steel and aluminum; six manufacturing steps are
 * described, three of them from industry-level sources."
 */
export function materialsSentence(input: {
  materials: readonly string[];
  steps: number;
  probableSteps: number;
}): string {
  const materials = input.materials.map(prose);
  const made =
    materials.length === 0
      ? 'No material is named for this part'
      : `Made from ${joinNames(materials)}`;
  if (input.steps === 0) {
    return `${made}.`;
  }
  const described = `${countWord(input.steps)} manufacturing ${input.steps === 1 ? 'step is' : 'steps are'} described`;
  const source =
    input.probableSteps === 0
      ? 'none from industry-level sources'
      : input.probableSteps === input.steps
        ? 'all from industry-level sources'
        : `${countWord(input.probableSteps)} of them from industry-level sources`;
  return `${made}; ${described}, ${source}.`;
}
