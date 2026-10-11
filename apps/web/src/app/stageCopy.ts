import { LEGEND_ITEMS, siteCountWords, type LegendItem, type LegendKind } from '../data';

/** The marks the stage's legend can name. A company address is a mark of the stage, not of the data's legend. */
export type StageLegendKind = LegendKind | 'company';

/**
 * The legend's words for the stage. They replace the data's wording where the stage draws a mark more
 * exactly: a candidate site is a site on record for its maker, and the possible path is a straight line, not
 * a shipment. The data's legend keeps the other kinds. Kept here, in the stage's own folder, until the
 * legend moves into the data layer.
 */
const STAGE_LEGEND: Partial<Record<LegendKind, Pick<LegendItem, 'term' | 'meaning'>>> = {
  site: {
    term: 'Candidate site',
    meaning: 'a site on record for its maker. No source says that it made this part.',
  },
  possible: {
    term: 'Possible path',
    meaning: 'straight-line distance to where it was sold, not a shipment.',
  },
};

export const COMPANY_LEGEND: Pick<LegendItem, 'term' | 'meaning'> = {
  term: 'Company address',
  meaning: "the maker's own address. It is not a site, and no line joins it to a part.",
};

/** The stage's legend entries for the kinds a figure draws, in the data's order. */
export function stageLegend(
  kinds: ReadonlySet<StageLegendKind>,
): (Pick<LegendItem, 'term' | 'meaning'> & { kind: StageLegendKind })[] {
  const entries: (Pick<LegendItem, 'term' | 'meaning'> & { kind: StageLegendKind })[] = [];
  for (const item of LEGEND_ITEMS) {
    if (!kinds.has(item.kind)) {
      continue;
    }
    const copy = STAGE_LEGEND[item.kind] ?? item;
    entries.push({ kind: item.kind, term: copy.term, meaning: copy.meaning });
  }
  if (kinds.has('company')) {
    entries.push({ kind: 'company', ...COMPANY_LEGEND });
  }
  return entries;
}

/** "One site on record" or "Eight sites on record": the count the sentences use, in the same words. */
export function candidateSitesPhrase(count: number): string {
  return count === 1 ? 'One site on record' : `${siteCountWords(count)} sites on record`;
}

/**
 * The accessible name of the globe: what it shows, in words, with the one site count the copy uses. The
 * name does not say that a place "may come from" a part, and it says nothing a reader cannot check.
 */
export function globeFigureName(input: {
  part: string | null;
  sites: number;
  countries: number;
  located: number;
}): string {
  if (input.part !== null) {
    return `Globe: ${candidateSitesPhrase(input.sites)} for ${input.part}`;
  }
  if (input.sites > 0) {
    const where =
      input.countries === 1
        ? 'in one country'
        : `in ${siteCountWords(input.countries, false)} countries`;
    return `Globe: ${candidateSitesPhrase(input.sites)} ${where}`;
  }
  return `Globe: ${input.located} located ${input.located === 1 ? 'place' : 'places'}`;
}
