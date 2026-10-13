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
  it('introduces the whole bicycle and the study’s purpose rather than one component’s finding', () => {
    expect(summary).toMatch(/road bike/);
    expect(summary).toMatch(/makers and materials/);
    expect(summary).not.toMatch(/Shimano|FY2022|company sites/);
    expect(meta.summary_facts).toBeUndefined();
  });

  it('retains the verified site count in the relevant component finding', () => {
    const count = candidateSiteCount(bundle, ['rear_derailleur']);
    expect(count).toBe(5);
    const sentence = whoSentenceFor(bundle, 'rear_derailleur');
    expect(sentence).toContain(`${siteCountWords(count)} Shimano sites are on record`);
    expect(sentence).toContain('rear derailleur');
  });

  it('keeps the summary to one sentence of at most 160 characters', () => {
    expect(summary.length).toBeLessThanOrEqual(160);
    expect(summary.endsWith('.')).toBe(true);
  });
});
