// The data layer: pure selectors over one bundle. Features and the page import from here. This
// folder imports only from the contract, so the graph and evidence rules have one home.
export { indexBundle, resolve, unique, type BundleIndex } from './resolve';
export {
  DEG,
  greatCircleAngle,
  greatCircleInterpolate,
  sphereCentroid,
  type GeoPosition,
} from './distance';
export {
  countTierIds,
  lineTier,
  partitionByTier,
  tierCounts,
  tierOfClaims,
  type TierCounts,
} from './tiers';
export {
  candidateSites,
  isContextRelationship,
  makerSites,
  SITE_RELATIONSHIP,
  supplyChainFor,
  supplyEdges,
} from './supply';
export {
  farthestSite,
  kmFromPurchase,
  placeName,
  placeRoles,
  primaryPlaceByNode,
  purchasePlace,
  type PlaceRole,
} from './places';
export { processesForNode } from './processes';
export { gapsForNode, gapsTouching, groupGaps, GAP_PREVIEW_COUNT } from './gaps';
export { conflictPairs, type ConflictPair, type ConflictSide } from './conflicts';
export { chainClaimIds, headlineClaim } from './claims';
export { formatDay, formatKm, formatUtc, padNumber, shortHash } from './format';
export { sourceKindCounts } from './sources';
export { isUnverifiedSnapshot, unverifiedCitationCount, unverifiedSentence } from './captures';
export {
  LEGEND_ITEMS,
  SCOPE_LABEL,
  SOURCE_KIND_LABEL,
  STATUS_LABEL,
  TIER_LABEL,
  UNVERIFIED_LABEL,
  UNVERIFIED_NOTE,
  TIER_NOTE,
  type LegendItem,
  type LegendKind,
} from './labels';
