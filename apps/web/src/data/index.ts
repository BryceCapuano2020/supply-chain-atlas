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
  precisionRank,
  primaryPlaceByNode,
  purchasePlace,
  type PlaceRole,
} from './places';
export { processesForNode } from './processes';
export { gapsForNode, gapsTouching, groupGaps, GAP_PREVIEW_COUNT } from './gaps';
export { chainClaimIds, headlineClaim, leadClaims } from './claims';
export { chainTree, type ChainTree } from './chain';
export { catalogNumberLabel, formatDay, formatKm, formatUtc, padNumber, shortHash } from './format';
export { sourceKindCounts } from './sources';
export { isUnverifiedSnapshot, unverifiedCitationCount, unverifiedCountSentence } from './captures';
export {
  LEGEND_ITEMS,
  SCOPE_LABEL,
  SOURCE_KIND_LABEL,
  STATUS_LABEL,
  TIER_LABEL,
  TIER_NOTE,
  UNVERIFIED_NOTE,
  UNVERIFIED_TAG,
  type LegendItem,
  type LegendKind,
} from './labels';
