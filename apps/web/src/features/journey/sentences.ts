/** "1 part" or "16 parts". Counts are always written as digits, so a reader can check them. */
export function countOf(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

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

/** The overview's sentence on candidate sites: how many sites, across how many makers. */
export function overviewSitesSentence(siteCount: number, makerCount: number): string {
  return `Makers operate ${countOf(siteCount, 'site')} across ${countOf(makerCount, 'maker')}. No source says which one made each part.`;
}
