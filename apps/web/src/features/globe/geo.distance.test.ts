import { describe, expect, it } from 'vitest';
import { distanceKm, visibleCapDeg } from './geo';

describe('distanceKm', () => {
  it('matches known city pairs to within a few kilometres', () => {
    const sanFrancisco = { lat: 37.7749, lon: -122.4194 };
    const newYork = { lat: 40.7128, lon: -74.006 };
    const london = { lat: 51.5074, lon: -0.1278 };
    const paris = { lat: 48.8566, lon: 2.3522 };
    const tokyo = { lat: 35.6762, lon: 139.6503 };
    expect(distanceKm(sanFrancisco, newYork)).toBeGreaterThan(4120);
    expect(distanceKm(sanFrancisco, newYork)).toBeLessThan(4140);
    expect(distanceKm(london, paris)).toBeGreaterThan(338);
    expect(distanceKm(london, paris)).toBeLessThan(348);
    expect(distanceKm(sanFrancisco, tokyo)).toBeGreaterThan(8230);
    expect(distanceKm(sanFrancisco, tokyo)).toBeLessThan(8300);
  });

  it('is zero for the same place and symmetric', () => {
    const a = { lat: 22.5431, lon: 114.0579 };
    const b = { lat: 1.3521, lon: 103.8198 };
    expect(distanceKm(a, a)).toBeCloseTo(0, 6);
    expect(distanceKm(a, b)).toBeCloseTo(distanceKm(b, a), 6);
  });

  it('spans half the circumference between antipodes', () => {
    const half = Math.PI * 6371.0088;
    expect(distanceKm({ lat: 0, lon: 0 }, { lat: 0, lon: 180 })).toBeCloseTo(half, 0);
  });
});

describe('visibleCapDeg', () => {
  it('is 60 degrees for a camera 1 radius off the surface and grows with altitude', () => {
    expect(visibleCapDeg(1)).toBeCloseTo(60, 6);
    expect(visibleCapDeg(3)).toBeGreaterThan(visibleCapDeg(1.5));
    expect(visibleCapDeg(0)).toBeCloseTo(0, 6);
  });
});
