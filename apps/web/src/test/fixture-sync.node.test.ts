import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { parseBundle } from '../contract/schema';
import { validateBundle } from '../contract/validate';

import { testBikeBundle } from './fixtures/bundle';
import { testKettleBundle } from './fixtures/kettle';
import { testMakers, testPlaces } from './fixtures/registry';

const fixtures = resolve(dirname(fileURLToPath(import.meta.url)), 'fixtures');

function readJson(name: string): unknown {
  return JSON.parse(readFileSync(resolve(fixtures, name), 'utf8')) as unknown;
}

describe('test bike fixture as JSON', () => {
  const exported = readJson('test-bike.bundle.json');

  it('matches the TypeScript fixture, so CI can run the Python gate on the JSON', () => {
    // If this fails, regenerate the JSON from testBikeBundle (see the fixture header).
    expect(exported).toEqual(testBikeBundle);
  });

  it('passes the zod schema and the integrity checks', () => {
    expect(parseBundle(exported).id).toBe('test-bike');
    expect(validateBundle(parseBundle(exported))).toEqual([]);
  });
});

describe('test kettle fixture as JSON', () => {
  const exported = readJson('test-kettle.bundle.json');

  it('matches the TypeScript fixture, so CI can run the Python gate on the JSON', () => {
    expect(exported).toEqual(testKettleBundle);
  });

  it('passes the zod schema and the integrity checks, and is a different kind of item', () => {
    const bundle = parseBundle(exported);
    expect(bundle.id).toBe('test-kettle');
    expect(bundle.nodes.filter((node) => node.kind === 'component')).toHaveLength(5);
    expect(validateBundle(bundle)).toEqual([]);
  });
});

describe('test registry fixture as JSON', () => {
  const exported = readJson('test-registry.json');

  it('matches the TypeScript fixture, so the Python cross-catalogue check reads the same records', () => {
    expect(exported).toEqual({ makers: testMakers, places: testPlaces });
  });
});
