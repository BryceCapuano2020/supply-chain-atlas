import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { openQuestionsFor } from '../../data';

import type { Bundle } from '../../contract/types';

const HERE = dirname(fileURLToPath(import.meta.url));
const realBundle = JSON.parse(
  readFileSync(resolve(HERE, '../../../../../data/products/xlab-rs7/bundle.json'), 'utf8'),
) as Bundle;

describe('the real study open-question counts', () => {
  it('keeps the unique study total and the part groups aligned with the shared selector', () => {
    expect(realBundle.gaps).toHaveLength(24);
    expect(openQuestionsFor(realBundle, 'frame')).toHaveLength(5);
    expect(openQuestionsFor(realBundle, 'rear_derailleur')).toHaveLength(5);
  });
});
