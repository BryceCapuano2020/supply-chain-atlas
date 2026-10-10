import { geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { describe, expect, it } from 'vitest';

import { pathProjection, screenPoint, sphereRadiusPx, type PlateSize } from './projection';

const PLATE: PlateSize = { width: 503, height: 480 };
const VIEW = { lat: 20, lon: 110, zoom: 1 };
const CENTRE = { x: PLATE.width / 2, y: PLATE.height / 2 };

/** A canvas-like context that records the points of a path, for checking where it runs. */
function recorder() {
  const points: { x: number; y: number }[] = [];
  return {
    points,
    context: {
      beginPath() {
        points.length = 0;
      },
      moveTo(x: number, y: number) {
        points.push({ x, y });
      },
      lineTo(x: number, y: number) {
        points.push({ x, y });
      },
      closePath: () => undefined,
    },
  };
}

describe('sphereRadiusPx', () => {
  it('gives the sphere a diameter of at least 470 px in the 480 px plate at zoom 1', () => {
    expect(2 * sphereRadiusPx(PLATE, 1)).toBeGreaterThanOrEqual(470);
    expect(sphereRadiusPx(PLATE, 3)).toBeCloseTo(3 * sphereRadiusPx(PLATE, 1), 9);
  });
});

describe('screenPoint', () => {
  it('puts the view centre in the middle of the plate, on the near side', () => {
    const at = screenPoint(VIEW, PLATE, VIEW.lat, VIEW.lon);
    expect(at.x).toBeCloseTo(CENTRE.x, 6);
    expect(at.y).toBeCloseTo(CENTRE.y, 6);
    expect(at.facing).toBeCloseTo(1, 9);
    expect(at.visible).toBe(true);
  });

  it('agrees with the d3 orthographic projection the paths are drawn with', () => {
    const projection = pathProjection(VIEW, PLATE);
    for (const [lat, lon] of [
      [35, 120],
      [1, 104],
      [-20, 140],
      [55, 80],
    ] as const) {
      const d3Point = projection([lon, lat]);
      const own = screenPoint(VIEW, PLATE, lat, lon);
      expect(d3Point).not.toBeNull();
      expect(own.x).toBeCloseTo(d3Point?.[0] ?? NaN, 4);
      expect(own.y).toBeCloseTo(d3Point?.[1] ?? NaN, 4);
    }
  });

  it('is not visible on the far side of the globe', () => {
    const far = screenPoint(VIEW, PLATE, -20, 110 + 180);
    expect(far.facing).toBeLessThan(0);
    expect(far.visible).toBe(false);
  });

  it('is not visible on the near side when it lies off the plate, as a zoomed globe leaves it', () => {
    const zoomed = { ...VIEW, zoom: 6 };
    const offPlate = screenPoint(zoomed, PLATE, VIEW.lat, VIEW.lon + 20);
    expect(offPlate.facing).toBeGreaterThan(0);
    expect(offPlate.x).toBeGreaterThan(PLATE.width);
    expect(offPlate.visible).toBe(false);
  });

  it('places a point at the limb at the sphere radius from the centre', () => {
    // 90 degrees from the view centre, due south: on the limb.
    const onLimb = screenPoint(VIEW, PLATE, -70, VIEW.lon);
    const distance = Math.hypot(onLimb.x - CENTRE.x, onLimb.y - CENTRE.y);
    expect(distance).toBeCloseTo(sphereRadiusPx(PLATE, 1), 4);
  });
});

describe('arc clipping at the limb', () => {
  it('ends a path that runs to the far side exactly at the limb', () => {
    const projection = pathProjection(VIEW, PLATE);
    const { points, context } = recorder();
    const path = geoPath(projection, context as unknown as CanvasRenderingContext2D);
    const arc: GeoPermissibleObjects = {
      type: 'LineString',
      coordinates: [
        [110, 20],
        [110 + 150, 20],
      ],
    };
    context.beginPath();
    path(arc);
    const last = points[points.length - 1];
    expect(last).toBeDefined();
    const distance = Math.hypot((last?.x ?? 0) - CENTRE.x, (last?.y ?? 0) - CENTRE.y);
    expect(distance).toBeCloseTo(sphereRadiusPx(PLATE, 1), 0);
  });

  it('draws a path wholly on the near side without clipping it', () => {
    const projection = pathProjection(VIEW, PLATE);
    const { points, context } = recorder();
    const path = geoPath(projection, context as unknown as CanvasRenderingContext2D);
    context.beginPath();
    path({
      type: 'LineString',
      coordinates: [
        [110, 20],
        [100, 10],
      ],
    });
    const end = screenPoint(VIEW, PLATE, 10, 100);
    const last = points[points.length - 1];
    expect(last?.x).toBeCloseTo(end.x, 0);
    expect(last?.y).toBeCloseTo(end.y, 0);
  });
});
