import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'tokens.css'), 'utf8');

function token(name: string): string {
  const match = new RegExp(`--${name}:\\s*([^;]+);`).exec(css);
  if (!match?.[1]) throw new Error(`token --${name} is not defined in tokens.css`);
  return match[1].trim();
}

function channel(value: number): number {
  const scaled = value / 255;
  return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const digits = hex.replace('#', '');
  const [r = 0, g = 0, b = 0] = [0, 2, 4].map((start) =>
    Number.parseInt(digits.slice(start, start + 2), 16),
  );
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG 2.x contrast ratio between two six-digit hex colours. */
function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const paper = token('color-paper');
const panel = token('color-panel');
const accentLight = token('color-accent-light');

describe('colour tokens', () => {
  it('parses to six-digit hex values', () => {
    for (const name of ['color-paper', 'color-panel', 'color-muted', 'color-accent-text']) {
      expect({ name, value: token(name) }).toEqual({
        name,
        value: expect.stringMatching(/^#[0-9a-f]{6}$/i) as string,
      });
    }
  });

  it('keeps small muted text at WCAG AA (4.5:1) on paper, panel and the accent tint', () => {
    const muted = token('color-muted');
    expect(contrast(muted, paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(muted, panel)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(muted, accentLight)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps small accent text at WCAG AA (4.5:1) on paper, panel and the accent tint', () => {
    const accentText = token('color-accent-text');
    expect(contrast(accentText, paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(accentText, panel)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(accentText, accentLight)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps the ink text colour at WCAG AAA (7:1) on paper', () => {
    expect(contrast(token('color-ink'), paper)).toBeGreaterThanOrEqual(7);
  });

  it('keeps rules and large accent type as the original orange, not the darker text tone', () => {
    expect(token('color-accent')).toBe('#b64f2c');
  });

  it('sets the label size to at least 11px', () => {
    expect(Number.parseFloat(token('label-size'))).toBeGreaterThanOrEqual(11);
  });
});
