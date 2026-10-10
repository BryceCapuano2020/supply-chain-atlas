import { describe, expect, it } from 'vitest';
import {
  captionLines,
  CAPTION_MAX_CHARS,
  completeSentences,
  completeStatement,
} from './statements';

describe('completeStatement', () => {
  it('keeps a statement within the limit whole and collapses whitespace', () => {
    expect(completeStatement('  The frame   is carbon.  ')).toBe('The frame is carbon.');
  });

  it('keeps only the first sentence of a long statement when that sentence fits', () => {
    const long = `Short first sentence. ${'x'.repeat(CAPTION_MAX_CHARS)} and more.`;
    expect(completeStatement(long)).toBe('Short first sentence.');
  });

  it('skips a long statement whose first sentence does not end in a full stop', () => {
    const long = `${'word '.repeat(60)}`.trim();
    expect(completeStatement(long)).toBeNull();
  });

  it('skips a long statement whose first sentence is itself too long', () => {
    const long = `${'a'.repeat(CAPTION_MAX_CHARS + 10)}. Then more.`;
    expect(completeStatement(long)).toBeNull();
  });

  it('returns null for empty text', () => {
    expect(completeStatement('   ')).toBeNull();
  });

  it('never returns text that ends in an ellipsis', () => {
    const samples = [
      `One. ${'b'.repeat(300)}`,
      'Plain statement with no stop',
      `${'c '.repeat(120)}end.`,
    ];
    for (const sample of samples) {
      const result = completeStatement(sample);
      expect(result === null || (!result.endsWith('…') && !result.endsWith('...'))).toBe(true);
    }
  });
});

describe('completeSentences', () => {
  it('joins whole sentences while they fit', () => {
    expect(completeSentences('One. Two. Three.', 12)).toBe('One. Two.');
  });

  it('falls back to a single long statement rule when the first sentence does not fit', () => {
    expect(completeSentences(`${'z'.repeat(200)}.`, 180)).toBeNull();
  });
});

describe('captionLines', () => {
  it('lists cited statements before probable ones, shorter first', () => {
    const lines = captionLines([
      { statement: 'A probable industry note about the material.', tier: 'probable' },
      { statement: 'A longer cited statement that names the company.', tier: 'cited' },
      { statement: 'Cited short.', tier: 'cited' },
    ]);
    expect(lines.map((line) => line.text)).toEqual([
      'Cited short.',
      'A longer cited statement that names the company.',
    ]);
  });

  it('takes at most the requested number of lines and drops duplicates', () => {
    const lines = captionLines(
      [
        { statement: 'Same.', tier: 'cited' },
        { statement: 'Same.', tier: 'cited' },
        { statement: 'Other.', tier: 'cited' },
        { statement: 'Third.', tier: 'cited' },
      ],
      2,
    );
    expect(lines).toHaveLength(2);
    expect(new Set(lines.map((line) => line.text)).size).toBe(2);
  });

  it('keeps the caption within its character budget, shortest lines first', () => {
    const long = `${'a'.repeat(150)}.`;
    const lines = captionLines(
      [
        { statement: long, tier: 'cited' },
        { statement: `${'b'.repeat(150)}.`, tier: 'cited' },
        { statement: 'Short one.', tier: 'cited' },
      ],
      2,
      200,
    );
    expect(lines.map((line) => line.text)).toEqual(['Short one.', long]);
    const alone = captionLines([{ statement: long, tier: 'cited' }], 2, 40);
    expect(alone).toHaveLength(1);
  });

  it('skips statements that cannot be shown whole', () => {
    const lines = captionLines([{ statement: 'word '.repeat(80), tier: 'cited' }]);
    expect(lines).toEqual([]);
  });
});
