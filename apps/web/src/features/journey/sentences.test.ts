import { describe, expect, it } from 'vitest';

import { candidateSentence, countOf, introStandfirst } from './sentences';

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
