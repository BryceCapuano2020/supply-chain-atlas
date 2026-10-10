import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// The import rules in eslint.config.js are written per feature folder. A folder that is missing from
// that list has no rules at all, so this reads both and fails when they disagree.
const FEATURES_DIR = join(process.cwd(), 'src', 'features');
const LINT_CONFIG = join(process.cwd(), 'eslint.config.js');

function featureFolders(): string[] {
  return readdirSync(FEATURES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function lintedFeatures(): string[] {
  const source = readFileSync(LINT_CONFIG, 'utf8');
  const match = /const FEATURES = \[([^\]]*)\];/.exec(source);
  if (match?.[1] === undefined) {
    throw new Error('eslint.config.js has no FEATURES list');
  }
  return [...match[1].matchAll(/'([^']+)'/g)].map((quoted) => quoted[1] ?? '').sort();
}

describe('feature folders and the lint boundaries agree', () => {
  it('finds the feature folders, so the check is not vacuous', () => {
    expect(featureFolders()).toContain('chain');
  });

  it('lists every folder under src/features in the lint config, so no feature is unbounded', () => {
    const missing = featureFolders().filter((name) => !lintedFeatures().includes(name));
    expect(missing).toEqual([]);
  });

  it('lists no feature that has no folder', () => {
    const stale = lintedFeatures().filter((name) => !featureFolders().includes(name));
    expect(stale).toEqual([]);
  });
});
