import { describe, expect, it } from 'vitest';

import { candidateSitesPhrase, COMPANY_LEGEND, globeFigureName, stageLegend } from './stageCopy';

describe('globeFigureName', () => {
  it('names the candidate sites of a part, with the count in words for one and figures for more', () => {
    expect(globeFigureName({ part: 'Frame', sites: 1, countries: 1, located: 2 })).toBe(
      'Globe: 1 candidate site for Frame',
    );
    expect(globeFigureName({ part: 'Rear derailleur', sites: 7, countries: 5, located: 9 })).toBe(
      'Globe: 7 candidate sites for Rear derailleur',
    );
  });

  it('names the count and the number of countries for the overview, and never says "may come from"', () => {
    const name = globeFigureName({ part: null, sites: 8, countries: 5, located: 11 });
    expect(name).toBe('Globe: 8 candidate sites in 5 countries');
    expect(name).not.toContain('may come from');
  });

  it('names located places when no site is named', () => {
    expect(globeFigureName({ part: null, sites: 0, countries: 0, located: 3 })).toBe(
      'Globe: 3 located places',
    );
  });
});

describe('candidateSitesPhrase', () => {
  it('is singular for one site only', () => {
    expect(candidateSitesPhrase(1)).toBe('1 candidate site');
    expect(candidateSitesPhrase(0)).toBe('0 candidate sites');
  });
});

describe('stageLegend', () => {
  it('states the possible path as a straight line to where it was sold, not a shipment', () => {
    const [entry] = stageLegend(new Set(['possible']));
    expect(entry).toMatchObject({ term: 'Possible path' });
    expect(`${entry?.term}: ${entry?.meaning}`).toBe(
      'Possible path: straight-line distance to where it was sold, not a shipment.',
    );
  });

  it('names a candidate site as a plant a maker operates, and a company address as its own mark', () => {
    const entries = stageLegend(new Set(['site', 'company']));
    expect(entries.map((entry) => entry.term)).toEqual(['Candidate site', COMPANY_LEGEND.term]);
    expect(entries[1]?.kind).toBe('company');
  });
});
