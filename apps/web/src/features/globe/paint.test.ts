import { describe, expect, it } from 'vitest';

import { arcStyle, markKind } from './paint';
import { withAlpha, type Palette } from './palette';

import type { GlobeArc, GlobePoint } from './data';

const PALETTE: Palette = {
  paper: '#f4f0e8',
  ink: '#24221e',
  muted: '#77736b',
  line: '#dcd6cb',
  accent: '#b64f2c',
  sea: '#eee9e0',
  land: '#f3efe6',
  border: 'rgba(119, 115, 107, 0.55)',
  graticule: '#dcd6cb',
};

const ARC: GlobeArc = {
  id: 'a',
  from: { lat: 0, lon: 0 },
  to: { lat: 1, lon: 1 },
  tier: 'cited',
  kind: 'cited',
  active: true,
};

describe('arcStyle', () => {
  it('draws a cited line solid, in the accent, at 2 px', () => {
    expect(arcStyle(ARC, PALETTE, 1)).toEqual({
      strokeStyle: withAlpha(PALETTE.accent, 1),
      lineWidth: 2,
      dash: [],
      dashOffset: 0,
    });
  });

  it('draws a probable line dashed in ink, which is industry-level and not confirmed', () => {
    const style = arcStyle({ ...ARC, tier: 'probable', kind: 'probable' }, PALETTE, 1);
    expect(style.dash.length).toBeGreaterThan(0);
    expect(style.strokeStyle).toBe(withAlpha(PALETTE.ink, 0.85));
  });

  it('draws a possible path as a fine dotted ink hairline at about 55 per cent', () => {
    const style = arcStyle({ ...ARC, tier: 'probable', kind: 'possible' }, PALETTE, 1);
    expect(style.lineWidth).toBeLessThan(1);
    expect(style.dash[0]).toBeLessThanOrEqual(1);
    expect(style.strokeStyle).toBe(withAlpha(PALETTE.ink, 0.55));
  });

  it('fades a line by its opacity', () => {
    expect(arcStyle(ARC, PALETTE, 0.22).strokeStyle).toBe(withAlpha(PALETTE.accent, 0.22));
  });
});

const POINT: GlobePoint = {
  id: 'p',
  lat: 0,
  lon: 0,
  label: 'P',
  caption: 'P',
  name: 'P',
  detail: null,
  tier: 'cited',
  active: false,
  precision: 'city',
  role: 'place',
  km: null,
};

describe('markKind', () => {
  it('makes every place a quiet dot in the overview, except the candidate sites and the shop', () => {
    expect(markKind({ ...POINT, active: true }, true)).toBe('quiet');
    expect(markKind({ ...POINT, site: true }, true)).toBe('site');
    expect(markKind({ ...POINT, purchase: true }, true)).toBe('purchase');
  });

  it('draws a company address as a grey square, even when it is active, and never as a site', () => {
    expect(markKind({ ...POINT, role: 'company', active: true }, false)).toBe('company');
    expect(markKind({ ...POINT, role: 'company', active: true }, true)).toBe('company');
  });

  it('draws a district, region or country candidate site as the soft ring, a city site as the ring', () => {
    expect(markKind({ ...POINT, site: true, precision: 'district' }, false)).toBe('siteSoft');
    expect(markKind({ ...POINT, site: true, precision: 'region' }, false)).toBe('siteSoft');
    expect(markKind({ ...POINT, site: true, precision: 'city' }, false)).toBe('site');
  });

  it('gives an active place the accent dot, a candidate site its ring, and the rest quiet dots', () => {
    expect(markKind({ ...POINT, active: true }, false)).toBe('active');
    expect(markKind({ ...POINT, site: true }, false)).toBe('site');
    expect(markKind(POINT, false)).toBe('quiet');
  });

  it('gives an industry total its large ring and a context place its grey dot', () => {
    expect(markKind({ ...POINT, role: 'industry' }, false)).toBe('industry');
    expect(markKind({ ...POINT, role: 'context' }, false)).toBe('context');
  });
});
