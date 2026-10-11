import { describe, expect, it } from 'vitest';

import {
  DEFAULT_VIEW,
  DISC_SHARE,
  fillZoom,
  MAX_ZOOM,
  MIN_ZOOM,
  sphereFocus,
  viewForFocus,
} from './framing';
import { sphereRadiusPx } from './projection';

import type { PlateSize } from './projection';

/** The plate sizes the globe is drawn at: the recording's two compositions, the page's stage, and a square. */
const PLATES: PlateSize[] = [
  { width: 917, height: 513 },
  { width: 1080, height: 440 },
  { width: 591, height: 408 },
  { width: 520, height: 520 },
  { width: 1920, height: 540 },
];

describe('fill: the sphere covers the plate edge to edge', () => {
  it.each(PLATES)('puts every corner of a %j plate inside the limb', (size) => {
    const radius = sphereRadiusPx(size, fillZoom(size));
    const halfDiagonal = Math.hypot(size.width, size.height) / 2;
    expect(radius).toBeGreaterThanOrEqual(halfDiagonal);
    // The margin keeps the corners just inside the limb, not on it.
    expect(radius).toBeLessThan(halfDiagonal * 1.05);
  });

  it('is more than the plate needs when a cluster frames further in', () => {
    const size = { width: 917, height: 513 };
    const view = viewForFocus({ lat: 0, lon: 0, zoom: 3, fit: 'fill' }, size);
    expect(view.zoom).toBe(3);
    expect(sphereRadiusPx(size, view.zoom)).toBeGreaterThan(
      Math.hypot(size.width, size.height) / 2,
    );
  });
});

describe('sphere: the whole disc fits the shorter side, with a margin', () => {
  it.each(PLATES)('draws the disc inside a %j plate with a margin', (size) => {
    const diameter = 2 * sphereRadiusPx(size, MIN_ZOOM);
    const shorter = Math.min(size.width, size.height);
    expect(diameter).toBeLessThanOrEqual(shorter);
    expect(diameter).toBeGreaterThanOrEqual(shorter * DISC_SHARE - 1e-9);
  });
});

describe('viewForFocus: only the two clean states, nothing between', () => {
  const size = { width: 917, height: 513 };

  it('shows the default view with no focus', () => {
    expect(viewForFocus(null, size)).toEqual(DEFAULT_VIEW);
  });

  it('shows the whole sphere, centred on the focus, for a sphere fit', () => {
    expect(viewForFocus({ lat: 10, lon: 20, zoom: 3, fit: 'sphere' }, size)).toEqual({
      lat: 10,
      lon: 20,
      zoom: MIN_ZOOM,
    });
  });

  it('raises a fill to the fill zoom where its own zoom is less, so no limb shows', () => {
    const view = viewForFocus({ lat: 10, lon: 20, zoom: 1.2, fit: 'fill' }, size);
    expect(view.zoom).toBeCloseTo(fillZoom(size), 12);
    expect(view.zoom).toBeGreaterThan(MIN_ZOOM);
  });

  it('never returns a zoom in the band between the sphere and the fill', () => {
    for (const zoom of [1, 1.1, 1.4, 1.8, 2.5, 3.5]) {
      for (const fit of ['sphere', 'fill'] as const) {
        const view = viewForFocus({ lat: 0, lon: 0, zoom, fit }, size);
        const clean = view.zoom === MIN_ZOOM || view.zoom >= fillZoom(size) - 1e-9;
        expect(clean).toBe(true);
      }
    }
  });

  it('treats a focus with no fit as a fill, the page default', () => {
    expect(viewForFocus({ lat: 0, lon: 0, zoom: 3 }, size).zoom).toBe(3);
  });

  it('keeps a fill view within the largest zoom the globe allows for a cluster', () => {
    expect(viewForFocus({ lat: 0, lon: 0, zoom: MAX_ZOOM, fit: 'fill' }, size).zoom).toBe(MAX_ZOOM);
  });
});

describe('sphereFocus', () => {
  it('centres the whole sphere on the places, with the latitude held inside the band', () => {
    const focus = sphereFocus([
      { lat: 80, lon: 10 },
      { lat: 78, lon: 12 },
    ]);
    expect(focus).toMatchObject({ lat: 60, zoom: MIN_ZOOM, fit: 'sphere' });
    expect(typeof focus?.lon).toBe('number');
  });

  it('is null for no places', () => {
    expect(sphereFocus([])).toBeNull();
  });
});
