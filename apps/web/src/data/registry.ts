import type { RegistryIndexDocument } from '../contract/schema';

/**
 * The studies that name a maker, by its registry id (mk-), in the order the index gives them. An
 * unknown id has no studies, so a page can say "appears in none yet" without a special case.
 */
export function studiesForMaker(index: RegistryIndexDocument, makerId: string): string[] {
  return [...(Object.hasOwn(index.makers, makerId) ? (index.makers[makerId] ?? []) : [])];
}

/** The studies that name a place, by its registry id (pl-). */
export function studiesForPlace(index: RegistryIndexDocument, placeId: string): string[] {
  return [...(Object.hasOwn(index.places, placeId) ? (index.places[placeId] ?? []) : [])];
}
