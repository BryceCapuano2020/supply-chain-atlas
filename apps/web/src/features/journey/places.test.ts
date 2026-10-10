import { describe, expect, it } from 'vitest';
import { testBikeBundle } from '../../test/fixtures/bundle';
import {
  farthestSite,
  formatKm,
  kmFromPurchase,
  placeName,
  placeRole,
  purchasePlace,
} from './places';

describe('places', () => {
  it('finds the purchase place and names it', () => {
    expect(purchasePlace(testBikeBundle)?.id).toBeDefined();
    expect(placeRole(testBikeBundle, purchasePlace(testBikeBundle)!)).toBe('purchase');
  });

  it('gives each located place a straight-line distance from the purchase place', () => {
    const purchase = purchasePlace(testBikeBundle)!;
    for (const place of testBikeBundle.places) {
      const km = kmFromPurchase(testBikeBundle, place);
      if (place.id === purchase.id) {
        expect(km).toBe(0);
      } else {
        expect(km).toBeGreaterThan(0);
        expect(km! % 10).toBe(0);
      }
    }
  });

  it('formats kilometres with separators and a unit', () => {
    expect(formatKm(8650.4)).toBe('8,650 km');
    expect(formatKm(42)).toBe('42 km');
  });

  it('strips the descriptive tail from a place label', () => {
    expect(placeName('Shenzhen · Xidesheng company context')).toBe('Shenzhen');
    expect(placeName('Singapore')).toBe('Singapore');
  });

  it('picks the farthest of a set of places, or none', () => {
    const places = testBikeBundle.places;
    const result = farthestSite(testBikeBundle, places);
    expect(result).not.toBeNull();
    for (const place of places) {
      expect(kmFromPurchase(testBikeBundle, place)!).toBeLessThanOrEqual(result!.km);
    }
    expect(farthestSite(testBikeBundle, [])).toBeNull();
  });
});
