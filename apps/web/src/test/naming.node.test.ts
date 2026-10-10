import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

// The app is product-agnostic: nothing in non-test source may name the product, its parts' makers or
// its sites. Test files and the test fixture may. This scan keeps the rule from regressing.
const FORBIDDEN = /bike|bicycle|rs7|shimano|x-lab|xds|toray|branta/i;
const SRC = join(process.cwd(), 'src');

function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) {
      return name === 'test' ? [] : sourceFiles(path);
    }
    const isSource = /\.(ts|tsx|css)$/.test(name);
    return isSource && !/\.test\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe('non-test source names no product', () => {
  it('finds at least the production modules, so the scan is not vacuous', () => {
    expect(sourceFiles(SRC).length).toBeGreaterThan(50);
  });

  it('contains none of the product, part-maker or company names', () => {
    const offenders = sourceFiles(SRC).flatMap((file) => {
      const lines = readFileSync(file, 'utf8').split('\n');
      return lines
        .map((line, index) => ({ line, index }))
        .filter(({ line }) => FORBIDDEN.test(line))
        .map(({ line, index }) => `${relative(SRC, file)}:${index + 1}: ${line.trim()}`);
    });
    expect(offenders).toEqual([]);
  });
});
