import { afterEach, describe, expect, it } from 'vitest';

import { mixHex, readPalette, withAlpha } from './palette';

const TOKENS: Record<string, string> = {
  '--color-paper': '#f4f0e8',
  '--color-panel': '#fbf9f4',
  '--color-ink': '#24221e',
  '--color-muted': '#77736b',
  '--color-line': '#dcd6cb',
  '--color-accent': '#b64f2c',
};

function setTokens(values: Record<string, string>): void {
  for (const [name, value] of Object.entries(values)) {
    document.documentElement.style.setProperty(name, value);
  }
}

afterEach(() => {
  for (const name of Object.keys(TOKENS)) {
    document.documentElement.style.removeProperty(name);
  }
});

describe('mixHex', () => {
  it('returns the ends at 0 and 1 and the midpoint between', () => {
    expect(mixHex('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mixHex('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
  });
});

describe('withAlpha', () => {
  it('writes rgba() from a hex colour', () => {
    expect(withAlpha('#b64f2c', 0.5)).toBe('rgba(182, 79, 44, 0.5)');
  });

  it('rejects anything that is not #rrggbb', () => {
    expect(() => withAlpha('orange', 0.5)).toThrow(/#rrggbb/);
  });
});

describe('readPalette', () => {
  it('reads base colours from the design tokens and derives the sea and land tones', () => {
    setTokens(TOKENS);
    const palette = readPalette();

    expect(palette.ink).toBe('#24221e');
    expect(palette.accent).toBe('#b64f2c');
    expect(palette.graticule).toBe('#dcd6cb');
    expect(palette.sea).toBe(mixHex('#f4f0e8', '#24221e', 0.07));
    expect(palette.border).toBe('rgba(119, 115, 107, 0.55)');
  });

  it('makes land a touch lighter than the sea', () => {
    setTokens(TOKENS);
    const palette = readPalette();
    const luminance = (hex: string) => {
      const value = Number.parseInt(hex.slice(1), 16);
      return ((value >> 16) & 255) + ((value >> 8) & 255) + (value & 255);
    };
    expect(luminance(palette.land)).toBeGreaterThan(luminance(palette.sea));
  });

  it('fails loudly when a token is missing rather than drawing black', () => {
    setTokens({ ...TOKENS, '--color-accent': '' });
    expect(() => readPalette()).toThrow(/--color-accent/);
  });
});
