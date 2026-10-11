import { describe, expect, it } from 'vitest';

import {
  candidateSentence,
  categoryNoun,
  introStandfirst,
  joinNames,
  materialsSentence,
  overviewLeadSentence,
  partSitesSentence,
  prose,
} from './sentences';

describe('introStandfirst', () => {
  it('states the three counts in words, with no places-we-can-name line', () => {
    expect(introStandfirst({ parts: 16, traced: 4, openQuestions: 23 })).toBe(
      'Sixteen parts. Four traced in depth. Twenty-three open questions.',
    );
  });

  it('writes the singular for one part and one question', () => {
    expect(introStandfirst({ parts: 1, traced: 1, openQuestions: 1 })).toBe(
      'One part. One traced in depth. One open question.',
    );
  });
});

describe('overviewLeadSentence', () => {
  it('names the noun, the site count and the question count', () => {
    expect(overviewLeadSentence({ traced: 4, sites: 8, questions: 23, noun: 'road bicycle' })).toBe(
      'Four parts in depth. Eight candidate sites on record, none confirmed for this road bicycle. Twenty-three open questions.',
    );
  });

  it('writes zero and one site without a plural', () => {
    expect(overviewLeadSentence({ traced: 2, sites: 0, questions: 3, noun: 'kettle' })).toBe(
      'Two parts in depth. No candidate site is on record for this kettle. Three open questions.',
    );
    expect(overviewLeadSentence({ traced: 1, sites: 1, questions: 1, noun: 'kettle' })).toBe(
      'One part in depth. One candidate site on record, not confirmed for this kettle. One open question.',
    );
  });
});

describe('categoryNoun', () => {
  it('lower-cases the category and falls back to "object"', () => {
    expect(categoryNoun('Road bicycle')).toBe('road bicycle');
    expect(categoryNoun('  ')).toBe('object');
    expect(categoryNoun(undefined)).toBe('object');
  });
});

describe('candidateSentence and partSitesSentence', () => {
  it('names the maker, the site count in words, and that no source says which one', () => {
    expect(candidateSentence('Shimano', 7, 'rear derailleur')).toBe(
      'Seven Shimano sites are on record. No source says which one made this rear derailleur.',
    );
  });

  it('says one site without claiming that it made the part', () => {
    expect(candidateSentence('XDS', 1, 'frame')).toBe(
      'One XDS site is on record. No source says whether it made this frame.',
    );
  });

  it('keeps a figure for ten sites and more, and never says "operates"', () => {
    expect(candidateSentence('Shimano', 12, 'chain')).toBe(
      '12 Shimano sites are on record. No source says which one made this chain.',
    );
    expect(candidateSentence('Shimano', 9, 'chain')).not.toContain('operate');
  });

  it('names several makers together, with their combined sites', () => {
    expect(
      partSitesSentence(
        [
          { label: 'Shimano', sites: 2 },
          { label: 'SRAM', sites: 1 },
        ],
        'chain',
      ),
    ).toBe(
      'Three sites are on record for Shimano and SRAM. No source says which one made this chain.',
    );
  });
});

describe('joinNames and prose', () => {
  it('joins names with commas and "and"', () => {
    expect(joinNames(['A'])).toBe('A');
    expect(joinNames(['A', 'B'])).toBe('A and B');
    expect(joinNames(['A', 'B', 'C'])).toBe('A, B and C');
    expect(joinNames([])).toBe('');
  });

  it('lower-cases a label but keeps acronyms and inner capitals', () => {
    expect(prose('Carbon fiber')).toBe('carbon fiber');
    expect(prose('USGS survey')).toBe('USGS survey');
    expect(prose('PAN precursor fiber')).toBe('PAN precursor fiber');
  });
});

describe('materialsSentence', () => {
  it('separates the part own steps from the material steps', () => {
    expect(
      materialsSentence({
        materials: ['Carbon fiber'],
        partSteps: 2,
        partProbable: 0,
        materialSteps: 4,
        materialProbable: 4,
      }),
    ).toBe(
      "Made from carbon fiber. The part's own process is described in two steps; the carbon fiber's production in four steps, from industry-level sources.",
    );
  });

  it('says when the part has no own step, and does not give the material steps to the part', () => {
    expect(
      materialsSentence({
        materials: ['Carbon fiber'],
        partSteps: 0,
        partProbable: 0,
        materialSteps: 3,
        materialProbable: 1,
      }),
    ).toBe(
      "Made from carbon fiber. No step is described for the part's own process; the carbon fiber's production in three steps, one of them from industry-level sources.",
    );
  });

  it('handles a part with no material and no step', () => {
    expect(
      materialsSentence({
        materials: [],
        partSteps: 0,
        partProbable: 0,
        materialSteps: 0,
        materialProbable: 0,
      }),
    ).toBe('No material is named for this part. No manufacturing step is described.');
  });

  it('handles materials with no step, and a part with steps and no named material', () => {
    expect(
      materialsSentence({
        materials: ['Steel'],
        partSteps: 0,
        partProbable: 0,
        materialSteps: 0,
        materialProbable: 0,
      }),
    ).toBe('Made from steel. No manufacturing step is described.');
    expect(
      materialsSentence({
        materials: [],
        partSteps: 1,
        partProbable: 1,
        materialSteps: 0,
        materialProbable: 0,
      }),
    ).toBe(
      "No material is named for this part. The part's own process is described in one step, from industry-level sources.",
    );
  });

  it('uses the materials, not the material, for several materials', () => {
    expect(
      materialsSentence({
        materials: ['Steel', 'Aluminum'],
        partSteps: 0,
        partProbable: 0,
        materialSteps: 2,
        materialProbable: 0,
      }),
    ).toBe(
      "Made from steel and aluminum. No step is described for the part's own process; the materials' production in two steps.",
    );
  });
});
