import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { parseBundle, parseIndex } from './schema';
import { validateBundle } from './validate';

const productsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../data/products');

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8')) as unknown;
}

const productFolders = readdirSync(productsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
  .map((entry) => entry.name)
  .filter((name) => existsSync(resolve(productsDir, name, 'bundle.json')))
  .sort();

describe('shipped product data', () => {
  it('finds at least one product folder with a bundle.json', () => {
    expect(productFolders.length).toBeGreaterThan(0);
  });

  it('has an index.json that satisfies the index schema', () => {
    const index = parseIndex(readJson(resolve(productsDir, 'index.json')));
    expect(index.map((entry) => entry.id).sort()).toEqual([...productFolders].sort());
  });

  for (const folder of productFolders) {
    it(`parses and checks ${folder}/bundle.json`, () => {
      const path = resolve(productsDir, folder, 'bundle.json');
      const bundle = parseBundle(readJson(path));

      expect({ path, id: bundle.id }).toEqual({ path, id: folder });
      expect({ path, problems: validateBundle(bundle) }).toEqual({ path, problems: [] });
    });
  }
});
