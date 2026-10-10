import { describe, expect, it } from 'vitest';
import type { GlobeArc, GlobePoint } from './data';
import {
  arcLayer,
  graticuleLayer,
  isPrecise,
  labelLayer,
  pointLayer,
  ringLayer,
  shortPlaceName,
} from './layers';
import type { Palette } from './palette';

const palette: Palette = {
  paper: '#f4f0e8',
  ink: '#24221e',
  muted: '#77736b',
  line: '#dcd6cb',
  accent: '#b64f2c',
  sea: '#e9e4da',
  land: '#f1ede5',
  border: 'rgba(119, 115, 107, 0.5)',
  graticule: '#dcd6cb',
};

const arc = (patch: Partial<GlobeArc>): GlobeArc => ({
  id: 'a',
  from: { lat: 0, lon: 0 },
  to: { lat: 10, lon: 10 },
  tier: 'cited',
  kind: 'cited',
  active: false,
  ...patch,
});

const point = (patch: Partial<GlobePoint>): GlobePoint => ({
  id: 'p',
  lat: 1,
  lon: 2,
  label: 'Somewhere',
  tier: 'cited',
  active: false,
  precision: 'city',
  ...patch,
});

describe('isPrecise', () => {
  it('treats site and city as precise, anything coarser or unknown as not', () => {
    expect(isPrecise('site')).toBe(true);
    expect(isPrecise('city')).toBe(true);
    expect(isPrecise('region')).toBe(false);
    expect(isPrecise('country')).toBe(false);
    expect(isPrecise('unknown')).toBe(false);
  });
});

describe('arcLayer', () => {
  it('draws a cited arc as a solid base with a travelling flow dash', () => {
    const [base, flow] = arcLayer([arc({ id: 'c' })], palette, false);
    expect(base).toMatchObject({
      key: 'c',
      stroke: 0.3,
      dashLength: 1,
      dashGap: 0,
      dashAnimateTime: 0,
    });
    expect(base?.color).toBe('rgba(182, 79, 44, 1)');
    expect(flow).toMatchObject({ key: 'c:flow', stroke: 0.6, dashLength: 0.04, dashGap: 0.96 });
    expect(flow?.dashAnimateTime).toBeGreaterThan(0);
  });

  it('draws a probable arc as a fine dashed ink line with no animation', () => {
    const [probable] = arcLayer([arc({ id: 'p', tier: 'probable' })], palette, false);
    expect(probable).toMatchObject({ key: 'p', stroke: null, dashAnimateTime: 0 });
    expect(probable?.dashLength).toBeGreaterThan(0);
    expect(probable?.dashGap).toBeGreaterThan(0);
    expect(probable?.color).toBe('rgba(36, 34, 30, 0.42)');
  });

  it('fades inactive arcs when something is active, and keeps active arcs strong', () => {
    const layers = arcLayer(
      [arc({ id: 'on', active: true }), arc({ id: 'off', active: false })],
      palette,
      true,
    );
    const colour = (key: string) => layers.find((layer) => layer.key === key)?.color;
    expect(colour('on')).toBe('rgba(182, 79, 44, 1)');
    expect(colour('off')).toBe('rgba(182, 79, 44, 0.16)');
  });

  it('carries endpoints in the order given: start is upstream', () => {
    const [base] = arcLayer(
      [arc({ from: { lat: 5, lon: 6 }, to: { lat: 7, lon: 8 } })],
      palette,
      false,
    );
    expect(base).toMatchObject({ startLat: 5, startLng: 6, endLat: 7, endLng: 8 });
  });
});

describe('pointLayer', () => {
  it('draws precise points as ink dots and active ones in accent', () => {
    const [idle, active] = pointLayer(
      [point({ id: 'i' }), point({ id: 'a', active: true })],
      palette,
      true,
    );
    expect(idle?.color).toBe('rgba(36, 34, 30, 0.3)');
    expect(active?.color).toBe('#b64f2c');
    expect(active?.radius).toBeGreaterThan(0);
  });

  it('draws imprecise points as a paper-coloured hollow mark', () => {
    const [country] = pointLayer([point({ precision: 'country' })], palette, false);
    expect(country?.color).toBe('#f4f0e8');
    expect(country?.radius).toBeGreaterThan(
      pointLayer([point({})], palette, false)[0]?.radius ?? 0,
    );
  });

  it('places the dot at the point coordinates, with longitude as lng', () => {
    const [dot] = pointLayer([point({ lat: 12, lon: -34 })], palette, false);
    expect(dot).toMatchObject({ lat: 12, lng: -34 });
  });
});

describe('ringLayer', () => {
  it('draws a closed circle of 25 vertices around each place', () => {
    const [ring] = ringLayer([point({ lat: 10, lon: 20 })], palette, false);
    expect(ring?.points).toHaveLength(25);
    const first = ring?.points[0];
    const last = ring?.points[24];
    expect(last?.lat).toBeCloseTo(first?.lat ?? NaN, 6);
    expect(last?.lng).toBeCloseTo(first?.lng ?? NaN, 6);
  });

  it('draws a wider ring for imprecise places', () => {
    const spread = (datum: { points: { lat: number }[] } | undefined) =>
      Math.max(...(datum?.points.map((p) => p.lat) ?? [0])) -
      Math.min(...(datum?.points.map((p) => p.lat) ?? [0]));
    const [precise] = ringLayer([point({ lat: 0, lon: 0 })], palette, false);
    const [coarse] = ringLayer([point({ lat: 0, lon: 0, precision: 'country' })], palette, false);
    expect(spread(coarse)).toBeGreaterThan(spread(precise));
  });

  it('colours active rings in accent', () => {
    const [ring] = ringLayer([point({ active: true })], palette, true);
    expect(ring?.color).toBe('rgba(182, 79, 44, 0.95)');
  });
});

describe('graticuleLayer', () => {
  it('draws meridians and parallels every 30 degrees in the line colour', () => {
    const paths = graticuleLayer(palette);
    const meridians = paths.filter((path) => path.key.startsWith('meridian'));
    const parallels = paths.filter((path) => path.key.startsWith('parallel'));
    expect(meridians).toHaveLength(12);
    expect(parallels.map((path) => path.key)).toEqual([
      'parallel:-60',
      'parallel:-30',
      'parallel:0',
      'parallel:30',
      'parallel:60',
    ]);
    expect(paths.every((path) => path.color === palette.graticule)).toBe(true);
  });
});

describe('shortPlaceName', () => {
  it('keeps the place before the separator and whole labels without one', () => {
    expect(shortPlaceName('Shenzhen · Xidesheng company context')).toBe('Shenzhen');
    expect(shortPlaceName('Decatur, Alabama · Toray CMA')).toBe('Decatur, Alabama');
    expect(shortPlaceName('Test Assembly Hall')).toBe('Test Assembly Hall');
    expect(shortPlaceName(' · only')).toBe(' · only');
  });
});

describe('labelLayer', () => {
  it('labels only the active places, and flags imprecise ones', () => {
    expect(
      labelLayer([point({ id: 'c', label: 'Coarse', active: true, precision: 'country' })]),
    ).toEqual([{ id: 'c', lat: 1, lng: 2, label: 'Coarse', imprecise: true }]);
    expect(
      labelLayer([
        point({ id: 'a', label: 'Alpha', active: true }),
        point({ id: 'b', label: 'Beta' }),
      ]),
    ).toEqual([{ id: 'a', lat: 1, lng: 2, label: 'Alpha', imprecise: false }]);
  });
});
