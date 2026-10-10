import { describe, expect, it } from 'vitest';

import {
  candidateSentence,
  countWord,
  introStandfirst,
  joinNames,
  materialsSentence,
  overviewLeadSentence,
  prose,
} from './sentences';
import { countOf } from './statements';

describe('introStandfirst', () => {
  it('writes the three counts in the agreed pattern', () => {
    expect(introStandfirst({ parts: 16, places: 19, openQuestions: 22 })).toBe(
      '16 parts. 19 places we can name. 22 things no source would tell us.',
    );
  });

  it('uses singular forms for a count of one', () => {
    expect(introStandfirst({ parts: 1, places: 1, openQuestions: 1 })).toBe(
      '1 part. 1 place we can name. 1 thing no source would tell us.',
    );
  });

  it('writes zero in the plural', () => {
    expect(introStandfirst({ parts: 0, places: 0, openQuestions: 0 })).toBe(
      '0 parts. 0 places we can name. 0 things no source would tell us.',
    );
  });
});

describe('candidateSentence', () => {
  it('names the maker and the count, and says no source ties a site to the part', () => {
    expect(candidateSentence('Shimano', 7)).toBe(
      'Shimano operates 7 sites. No source says which one made this part.',
    );
  });

  it('uses the singular for one site', () => {
    expect(candidateSentence('XDS', 1)).toBe(
      'XDS operates 1 site. No source says that it made this part.',
    );
  });
});

describe('countOf', () => {
  it('pluralises by count', () => {
    expect(countOf(2, 'source')).toBe('2 sources');
    expect(countOf(1, 'source')).toBe('1 source');
  });
});

describe('overviewLeadSentence', () => {
  it('writes the three counts in the agreed pattern', () => {
    expect(overviewLeadSentence({ parts: 4, sites: 8, questions: 23 })).toBe(
      '4 parts traced. 8 sites that might have made them. 23 questions no source answers.',
    );
  });

  it('uses the singular for one of each', () => {
    expect(overviewLeadSentence({ parts: 1, sites: 1, questions: 1 })).toBe(
      '1 part traced. 1 site that might have made them. 1 question no source answers.',
    );
  });
});

describe('materialsSentence', () => {
  it('reads a single material in lower case, and a list with a last "and"', () => {
    expect(materialsSentence({ materials: ['Steel'], steps: 0, probableSteps: 0 })).toBe(
      'Made from steel.',
    );
    expect(
      materialsSentence({ materials: ['Aluminum', 'Steel'], steps: 0, probableSteps: 0 }),
    ).toBe('Made from aluminum and steel.');
  });

  it('writes the number of steps in words, and the probable ones as "three of them"', () => {
    expect(
      materialsSentence({
        materials: ['Carbon fiber'],
        steps: 6,
        probableSteps: 3,
      }),
    ).toBe(
      'Made from carbon fiber; six manufacturing steps are described, three of them from industry-level sources.',
    );
  });

  it('says "none from industry-level sources" when no step is probable, and "all" when every one is', () => {
    expect(materialsSentence({ materials: ['Steel'], steps: 3, probableSteps: 0 })).toBe(
      'Made from steel; three manufacturing steps are described, none from industry-level sources.',
    );
    expect(materialsSentence({ materials: ['Steel'], steps: 2, probableSteps: 2 })).toBe(
      'Made from steel; two manufacturing steps are described, all from industry-level sources.',
    );
  });

  it('reads one step singular, with its own clause', () => {
    expect(materialsSentence({ materials: ['Steel'], steps: 1, probableSteps: 0 })).toBe(
      'Made from steel; one manufacturing step is described, none from industry-level sources.',
    );
    expect(materialsSentence({ materials: ['Steel'], steps: 1, probableSteps: 1 })).toBe(
      'Made from steel; one manufacturing step is described, all from industry-level sources.',
    );
  });

  it('keeps the capitals of acronyms and of names with a capital after the first letter', () => {
    expect(
      materialsSentence({
        materials: ['PAN precursor fiber', 'USGS data'],
        steps: 0,
        probableSteps: 0,
      }),
    ).toBe('Made from PAN precursor fiber and USGS data.');
  });

  it('says when no material is named, and drops the step clause when there are no steps', () => {
    expect(materialsSentence({ materials: [], steps: 0, probableSteps: 0 })).toBe(
      'No material is named for this part.',
    );
    expect(materialsSentence({ materials: [], steps: 10, probableSteps: 0 })).toBe(
      'No material is named for this part; 10 manufacturing steps are described, none from industry-level sources.',
    );
  });
});

describe('countWord and prose', () => {
  it('spells a count under ten, and keeps figures from ten on', () => {
    expect(countWord(0)).toBe('zero');
    expect(countWord(9)).toBe('nine');
    expect(countWord(10)).toBe('10');
  });

  it('lower-cases a label only when it is an ordinary name', () => {
    expect(prose('Carbon fiber')).toBe('carbon fiber');
    expect(prose('USGS')).toBe('USGS');
    expect(prose('iPhone glass')).toBe('iPhone glass');
  });
});

describe('joinNames', () => {
  it('joins one, two and more names as a plain list', () => {
    expect(joinNames([])).toBe('');
    expect(joinNames(['A'])).toBe('A');
    expect(joinNames(['A', 'B'])).toBe('A and B');
    expect(joinNames(['A', 'B', 'C', 'D'])).toBe('A, B, C and D');
  });
});
