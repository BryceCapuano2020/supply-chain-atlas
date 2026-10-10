import { describe, expect, it } from 'vitest';
import type { GlobeArc } from './data';
import { arcLayer, shortPlaceName } from './layers';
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
    expect(probable?.color).toBe('rgba(36, 34, 30, 0.8)');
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

describe('shortPlaceName', () => {
  it('keeps the part before the separator', () => {
    expect(shortPlaceName('Shenzhen · Xidesheng company context')).toBe('Shenzhen');
    expect(shortPlaceName('Sakai')).toBe('Sakai');
    expect(shortPlaceName('Ehime Prefecture, Japan · Toray Ehime complex')).toBe(
      'Ehime Prefecture',
    );
  });
});
