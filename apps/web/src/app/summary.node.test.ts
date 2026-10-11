import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { siteCountWords } from '../data';
import { whoSentenceFor } from '../features/journey';
import { candidateSiteCount } from '../features/journey/counts';

import type { Bundle } from '../contract/types';

const HERE = dirname(fileURLToPath(import.meta.url));
const STUDY = resolve(HERE, '../../../../research/xlab-rs7');

const bundle = JSON.parse(
  readFileSync(resolve(HERE, '../../../../data/products/xlab-rs7/bundle.json'), 'utf8'),
) as Bundle;
const summary = bundle.summary ?? '';
const meta = JSON.parse(readFileSync(resolve(STUDY, 'meta.json'), 'utf8')) as {
  summary_facts?: { candidate_sites: { part: string; count: number } };
};

describe('the summary of the study against the page it stands above', () => {
  const facts = meta.summary_facts?.candidate_sites;

  it('states the candidate-site count the bundle gives its part, and the page states that count', () => {
    expect(facts).toBeDefined();
    if (facts === undefined) {
      throw new Error('meta.json names no summary_facts');
    }
    expect(candidateSiteCount(bundle, [facts.part])).toBe(facts.count);
    const sentence = whoSentenceFor(bundle, facts.part);
    expect(sentence).toContain(`${siteCountWords(facts.count)} `);
    expect(sentence).toContain('sites are on record');
  });

  it('states the verified company-site count and reporting year', () => {
    if (facts === undefined) {
      throw new Error('meta.json names no summary_facts');
    }
    const phrase = `${siteCountWords(facts.count).toLowerCase()} company sites`;
    expect(summary.toLowerCase()).toContain(phrase);
    expect(summary).toContain('FY2022');
  });

  it('keeps the summary to one sentence of at most 160 characters', () => {
    expect(summary.length).toBeLessThanOrEqual(160);
    expect(summary.endsWith('.')).toBe(true);
  });
});
