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
  ]
    .filter(Boolean)
    .join(' ');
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
  /** Materials explicitly linked to the product build, by label. */
  materials: readonly string[];
  /** Materials linked to the owner's own unit rather than the published build. */
  ownerMaterials?: readonly string[];
  /** Materials with direct claims covering both the published build and owner's own unit. */
  sharedMaterials?: readonly string[];
  /** Context-only materials, grouped by what their evidence applies to. */
  contextualMaterials?: readonly { labels: readonly string[]; context: string }[];
  /** Whether the material is specified for this product or appears only in contextual sources. */
  materialApplicability?:
    'published_build' | 'company_context' | 'other_units' | 'industry_context' | 'unknown';
  /** A reader-facing name for the non-product scope of the material evidence. */
  materialContext?: string;
  /** The part name, used only to set the boundary around missing product-specific evidence. */
  partName?: string;
  /** Product-scoped manufacturing steps on the part's node, and how many use contextual sources. */
  partSteps: number;
  /** Scope of those direct part processes, kept distinct in the sentence. */
  partProcessScope?: 'published_build' | 'owner_unit' | 'published_build_and_owner_unit';
  partProbable: number;
  /** Manufacturing steps on material nodes, and how many use contextual sources. */
  materialSteps: number;
  materialProbable: number;
  /** Keep the full upstream production count in the recording, not the interactive caption. */
  includeContextualProduction?: boolean;
}

/**
 * The plain summary for the materials beat. Product-scoped evidence is stated as part of the build;
 * contextual materials stay attributed to their sources. Process claims are separated from the part's
 * manufacturing process. Examples:
 *
 *   "The published build specifies widget resin. The reviewed sources do not establish this part’s
 *   manufacturing process; production of widget resin is described in four steps, from industry sources."
 *
 *   "The reviewed sources do not specify what this part is made from. The reviewed sources do not
 *   establish this part’s manufacturing process."
 */
export function materialsSentence(input: MaterialsSentenceInput): string {
  const materials = input.materials.map(prose);
  const partName = input.partName ? prose(input.partName) : 'this part';
  const partVerb = /s$/i.test(partName) ? 'are' : 'is';
  const ownerMaterials = (input.ownerMaterials ?? []).map(prose);
  const sharedMaterials = (input.sharedMaterials ?? []).map(prose);
  const hasDirectMaterial = materials.length + ownerMaterials.length + sharedMaterials.length > 0;
  const productSpecific =
    input.materialApplicability === undefined || input.materialApplicability === 'published_build';
  const made = [
    !hasDirectMaterial
      ? `The reviewed sources do not specify what ${partName} ${partVerb} made from.`
      : materials.length > 0 && productSpecific
        ? `The published build specifies ${joinNames(materials)}.`
        : materials.length > 0
          ? `The reviewed sources do not specify what ${partName} ${partVerb} made from.`
          : '',
    ...(sharedMaterials.length > 0
      ? [`The published build and the owner’s own unit both specify ${joinNames(sharedMaterials)}.`]
      : []),
    ...(ownerMaterials.length > 0
      ? [`The owner’s own unit is reported to use ${joinNames(ownerMaterials)}.`]
      : []),
    ...(input.contextualMaterials ?? []).map(
      ({ labels, context }) => `${context} describe ${joinNames(labels.map(prose))}.`,
    ),
    ...(materials.length > 0 && !productSpecific && (input.contextualMaterials?.length ?? 0) === 0
      ? [`${input.materialContext ?? 'Contextual sources'} describe ${joinNames(materials)}.`]
      : []),
  ]
    .filter(Boolean)
    .join(' ');
  if (input.partSteps === 0 && (!input.includeContextualProduction || input.materialSteps === 0)) {
    return `${made} The reviewed sources do not establish this part’s manufacturing process.`;
  }
  const partClause =
    input.partSteps === 0
      ? 'The reviewed sources do not establish this part’s manufacturing process'
      : `${
          input.partProcessScope === 'owner_unit'
            ? 'The owner’s own unit records'
            : input.partProcessScope === 'published_build_and_owner_unit'
              ? 'The published build and the owner’s own unit record'
              : 'The published build records'
        } ${countWords(input.partSteps, false)} manufacturing ${plural(input.partSteps, 'process', 'processes')}`;
  if (!input.includeContextualProduction || input.materialSteps === 0) {
    return `${made} ${partClause}.`;
  }
  const materialNoun =
    materials.length === 1 && materials[0] !== undefined ? materials[0] : 'these materials';
  const materialClause = `production of ${materialNoun} is described in ${countWords(input.materialSteps, false)} ${plural(input.materialSteps, 'step', 'steps')}${industryTail(input.materialProbable, input.materialSteps)}`;
  return `${made} ${[partClause, materialClause].filter(Boolean).join('; ')}.`;
}
