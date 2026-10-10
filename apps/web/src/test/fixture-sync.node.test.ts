import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { parseBundle } from '../contract/schema';
import { validateBundle } from '../contract/validate';

import { testBikeBundle } from './fixtures/bundle';

const jsonPath = resolve(dirname(fileURLToPath(import.meta.url)), 'fixtures/test-bike.bundle.json');

describe('test bike fixture as JSON', () => {
  const exported = JSON.parse(readFileSync(jsonPath, 'utf8')) as unknown;

  it('matches the TypeScript fixture, so CI can run the Python gate on the JSON', () => {
    // If this fails, regenerate the JSON from testBikeBundle (see the fixture header).
    expect(exported).toEqual(testBikeBundle);
  });

  it('passes the zod schema and the integrity checks', () => {
    expect(parseBundle(exported).id).toBe('test-bike');
    expect(validateBundle(parseBundle(exported))).toEqual([]);
  });
});
