import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { parseBundle, parseJsonText } from '../contract/schema';
import { validateBundleAt } from '../contract/validate';

// The parity corpus: the same cases the Python gate runs (packages/validator/tests/test_corpus.py).
// For each case the app's reader (zod, validateBundle) must reach the same accept or reject verdict as
// the gate. The one exception is a case whose only codes are gate-only, which the app cannot check.
const here = dirname(fileURLToPath(import.meta.url));
const corpus = resolve(here, '../../../../packages/validator/tests/corpus');
const generator = resolve(here, '../../../../scripts/make_corpus.py');

interface Expectation {
  ok: boolean;
  codes: string[];
}

function gateOnlyCodes(): string[] {
  const match = /GATE_ONLY_CODES = \(([^)]*)\)/.exec(readFileSync(generator, 'utf8'));
  return [...(match?.[1] ?? '').matchAll(/"([a-z_]+)"/g)].map((item) => item[1] ?? '');
}

/** The verdict the app reaches for one file: the JSON reads, the schema holds, the integrity checks pass. */
function appVerdict(text: string, now: number): boolean {
  try {
    const bundle = parseBundle(parseJsonText(text));
    return validateBundleAt(bundle, now).length === 0;
  } catch {
    return false;
  }
}

const cases = readdirSync(corpus, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

describe('parity corpus', () => {
  it('finds the corpus the Python gate reads', () => {
    expect(cases.length).toBeGreaterThanOrEqual(250);
  });

  it('lists the same gate-only codes as the generator', () => {
    expect(gateOnlyCodes()).toEqual(['snapshot_hash_mismatch']);
  });

  it('exercises both verdicts, so an app that accepts everything cannot pass', () => {
    const verdicts = cases.map((name) => {
      const text = readFileSync(resolve(corpus, name, 'bundle.json'), 'utf8');
      return appVerdict(text, Date.now());
    });
    expect(verdicts.filter((ok) => ok).length).toBeGreaterThan(20);
    expect(verdicts.filter((ok) => !ok).length).toBeGreaterThan(200);
  });

  for (const name of cases) {
    it(`reaches the gate's verdict on ${name}`, () => {
      const expected = JSON.parse(
        readFileSync(resolve(corpus, name, 'expected.json'), 'utf8'),
      ) as Expectation;
      const text = readFileSync(resolve(corpus, name, 'bundle.json'), 'utf8');
      const gateOnly = gateOnlyCodes();
      const appOk = appVerdict(text, Date.now());
      const onlyGateCodes = !expected.ok && expected.codes.every((code) => gateOnly.includes(code));
      expect({ name, appOk }).toEqual({ name, appOk: onlyGateCodes ? true : expected.ok });
    });
  }
});
