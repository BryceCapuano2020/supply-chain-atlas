import { countWords, siteCountWords } from '../../data';

/** "part" or "parts", by count. */
function plural(count: number, singular: string, plurals = `${singular}s`): string {
  return count === 1 ? singular : plurals;
}

/**
 * The intro's standfirst, from the bundle's counts: "Sixteen parts. Four traced in depth. Twenty-three
 * open questions." Every number comes from `bundleCounts`.
 */
export function introStandfirst(counts: {
  parts: number;
  traced: number;
  openQuestions: number;
}): string {
  return [
    `${countWords(counts.parts)} ${plural(counts.parts, 'part')}.`,
    `${countWords(counts.traced)} traced in depth.`,
    `${countWords(counts.openQuestions)} open ${plural(counts.openQuestions, 'question')}.`,
  ].join(' ');
}

/**
 * The noun the copy uses for the item: its category, lower-cased, or "object" when the bundle names no
 * category.
 */
export function categoryNoun(category: string | undefined): string {
  const noun = (category ?? '').trim().toLowerCase();
  return noun === '' ? 'object' : noun;
}

/**
 * The overview's lead line: the count of parts in depth, the candidate sites on record, and the open
 * questions. The site clause is written for zero, one and more sites, and says none is confirmed.
 */
export function overviewLeadSentence(counts: {
  traced: number;
  sites: number;
  questions: number;
  noun: string;
}): string {
  const sites =
    counts.sites === 0
      ? `No candidate site is on record for this ${counts.noun}.`
      : counts.sites === 1
        ? `One candidate site on record, not confirmed for this ${counts.noun}.`
        : `${siteCountWords(counts.sites)} candidate sites on record, none confirmed for this ${counts.noun}.`;
  return [
    `${countWords(counts.traced)} ${plural(counts.traced, 'part')} in depth.`,
    sites,
    `${countWords(counts.questions)} open ${plural(counts.questions, 'question')}.`,
  ].join(' ');
}

/**
 * The sentence for a maker's candidate sites (E1): how many are on record, and that no source says which one
 * made the part. It states no date; the claims behind it carry their own. One site is said as one site.
 */
export function candidateSentence(makerLabel: string, siteCount: number, partName: string): string {
  if (siteCount === 1) {
    return `One ${makerLabel} site is on record. No source says whether it made this ${partName}.`;
  }
  return `${siteCountWords(siteCount)} ${makerLabel} sites are on record. No source says which one made this ${partName}.`;
}

/**
 * One sentence for all the makers of a part that have candidate sites (E1). A single maker reads as
 * `candidateSentence`; several are named together, so the caption keeps to one line.
 */
export function partSitesSentence(
  makers: readonly { label: string; sites: number }[],
  partName: string,
): string {
  const [only] = makers;
  if (makers.length === 1 && only !== undefined) {
    return candidateSentence(only.label, only.sites, partName);
  }
  const sites = makers.reduce((total, maker) => total + maker.sites, 0);
  const names = makers.map((maker) => maker.label);
  return `${siteCountWords(sites)} sites are on record for ${joinNames(names)}. No source says which one made this ${partName}.`;
}

/** Names in a list, as "A", "A and B", or "A, B and C". Empty for no names. */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) {
    return names[0] ?? '';
  }
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * A label set into a sentence. A name is lower-cased at its first letter, unless it is an acronym or
 * has a capital after its first letter (so "ACME" and "XYZ widget" keep their capitals).
 */
export function prose(label: string): string {
  if (label === label.toUpperCase() || /[A-Z]/.test(label.slice(1))) {
    return label;
  }
  return label.charAt(0).toLowerCase() + label.slice(1);
}

/** The industry-level tail of a steps clause: nothing when none is industry-level, its share when some are. */
function industryTail(probable: number, total: number): string {
  if (probable === 0 || total === 0) {
    return '';
  }
  return probable === total
    ? ', from industry-level sources'
    : `, ${countWords(probable, false)} of them from industry-level sources`;
}

export interface MaterialsSentenceInput {
  /** The materials the part is made from directly, by label. */
  materials: readonly string[];
  /** Manufacturing steps on the part's own node, and how many come from industry-level sources. */
  partSteps: number;
  partProbable: number;
  /** Manufacturing steps on the materials' nodes, and how many come from industry-level sources. */
  materialSteps: number;
  materialProbable: number;
}

/**
 * The plain summary of what a part is made of, for the "what it is made of" beat. The part's own steps
 * and the steps of its materials are counted apart, so a material's production is never said to be the
 * part's. Examples:
 *
 *   "Made from widget resin. The part's own process is described in two steps; the widget resin's
 *   production in four, from industry-level sources."
 *
 *   "No material is named for this part. No manufacturing step is described."
 */
export function materialsSentence(input: MaterialsSentenceInput): string {
  const materials = input.materials.map(prose);
  const made =
    materials.length === 0
      ? 'No material is named for this part.'
      : `Made from ${joinNames(materials)}.`;
  if (input.partSteps === 0 && input.materialSteps === 0) {
    return `${made} No manufacturing step is described.`;
  }
  const partClause =
    input.partSteps === 0
      ? "No step is described for the part's own process"
      : `The part's own process is described in ${countWords(input.partSteps, false)} ${plural(input.partSteps, 'step', 'steps')}${industryTail(input.partProbable, input.partSteps)}`;
  if (input.materialSteps === 0) {
    return `${made} ${partClause}.`;
  }
  const noun =
    materials.length === 1 && materials[0] !== undefined ? `${materials[0]}'s` : "materials'";
  const materialClause = `the ${noun} production in ${countWords(input.materialSteps, false)} ${plural(input.materialSteps, 'step', 'steps')}${industryTail(input.materialProbable, input.materialSteps)}`;
  return `${made} ${partClause}; ${materialClause}.`;
}
