/**
 * Colours for the globe. Every base colour is read from a design token at runtime, so the
 * tokens in src/styles/tokens.css stay the single source. Derived tones are mixes of tokens.
 */
export interface Palette {
  paper: string;
  ink: string;
  muted: string;
  line: string;
  accent: string;
  sea: string;
  land: string;
  border: string;
  graticule: string;
}

const TOKEN_NAMES = {
  paper: '--color-paper',
  panel: '--color-panel',
  ink: '--color-ink',
  muted: '--color-muted',
  line: '--color-line',
  accent: '--color-accent',
} as const;

type Rgb = readonly [number, number, number];

function parseHex(hex: string): Rgb {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (match?.[1] === undefined) {
    throw new Error(`Expected a #rrggbb colour, got "${hex}"`);
  }
  const value = Number.parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;
}

/** Mix of two #rrggbb colours; `t` = 0 gives `a`, 1 gives `b`. */
export function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = parseHex(a);
  const [br, bg, bb] = parseHex(b);
  return toHex([ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t]);
}

/** #rrggbb with an alpha, as rgba(). */
export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function readToken(style: CSSStyleDeclaration, name: string): string {
  const value = style.getPropertyValue(name).trim();
  if (value === '') {
    throw new Error(`Missing design token ${name}`);
  }
  return value;
}

export function readPalette(root: HTMLElement = document.documentElement): Palette {
  const style = getComputedStyle(root);
  const tokens = Object.fromEntries(
    Object.entries(TOKEN_NAMES).map(([key, name]) => [key, readToken(style, name)]),
  ) as Record<keyof typeof TOKEN_NAMES, string>;

  const sea = mixHex(tokens.paper, tokens.ink, 0.07);
  return {
    paper: tokens.paper,
    ink: tokens.ink,
    muted: tokens.muted,
    line: tokens.line,
    accent: tokens.accent,
    sea,
    land: mixHex(sea, tokens.panel, 0.6),
    border: withAlpha(tokens.muted, 0.55),
    graticule: tokens.line,
  };
}
