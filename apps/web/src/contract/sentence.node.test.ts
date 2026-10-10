import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { isOneSentence } from './schema';

// The same vectors the Python gate and the merge read (packages/validator/tests/vectors/summary.json).
interface Vector {
  id: string;
  input: string;
  ok: boolean;
  reason: string;
}

const vectors = JSON.parse(
  readFileSync(
    resolve(
      dirname(fileURLToPath(import.meta.url)),
      '../../../../packages/validator/tests/vectors/summary.json',
    ),
    'utf8',
  ),
) as Vector[];

describe('the one-sentence rule (N2) agrees with the gate on every vector', () => {
  it.each(vectors)('$id: $reason', (vector) => {
    expect(isOneSentence(vector.input)).toBe(vector.ok);
  });

  it('keeps the review bypasses refused and the vs. false positive accepted', () => {
    const byId = new Map(vectors.map((vector) => [vector.id, vector.ok]));
    expect(byId.get('review-bypass-no-space-before-uppercase')).toBe(false);
    expect(byId.get('review-bypass-ellipsis-joined')).toBe(false);
    expect(byId.get('review-false-positive-vs')).toBe(true);
  });
});
