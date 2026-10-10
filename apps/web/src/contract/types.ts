export type Tier = 'cited' | 'probable';
export type NodeKind = 'product' | 'component' | 'actor' | 'facility' | 'material';
export type ClaimStatus =
  | 'documented'
  | 'manufacturer_claim'
  | 'inferred'
  | 'anecdotal'
  | 'owner_reported'
  | 'unknown'
  | 'industry_typical';
export type ClaimScope =
  'published_build' | 'company_context' | 'owner_unit' | 'other_units' | 'industry_context';
export type SourceKind =
  | 'manufacturer'
  | 'retailer'
  | 'government'
  | 'reportage'
  | 'regulatory_mirror'
  | 'owner_anecdote'
  | 'owner_statement'
  | 'contractor'
  | 'industry_reporting'
  | 'manufacturer_catalog'
  | 'industry_data'
  | 'trade_statistics'
  | 'government_data';
export type TransportMode = 'sea' | 'air' | 'road' | 'rail' | 'unknown';
/** Schema 2.0 and 2.1 are still read. Schema 2.1 adds the catalog fields, 2.2 the registry ids. */
export type SchemaVersion = '2.0' | '2.1' | '2.2';
/** The local marker of a node or place with no registry record. The reason says why. */
export type RegistryMarker = 'local';

/** `url` is null only for owner statements that have no public URL. */
export interface Source {
  id: string;
  title: string;
  publisher: string;
  url: string | null;
  kind: SourceKind;
  retrieved_at: string;
}
export interface Snapshot {
  id: string;
  source_id: string;
  original_url: string | null;
  capture_method: string;
  retrieved_at: string;
  content: string;
  sha256: string;
}
export interface Citation {
  source_id: string;
  snapshot_id: string;
  locator: string;
  quote: string;
}
export interface Claim {
  id: string;
  subject_id: string;
  predicate: string;
  value: string;
  statement: string;
  status: ClaimStatus;
  scope: ClaimScope;
  tier: Tier;
  citations: Citation[];
  premise_claim_ids: string[];
  conflicts_with: string[];
}
export interface BundleNode {
  id: string;
  label: string;
  kind: NodeKind;
  category: string;
  chain_tier: 0 | 1 | 2 | 3 | null;
  claim_ids: string[];
  /** Schema 2.1: up to three claims, in order, that say the first things about this node. */
  lead_claim_ids?: string[] | undefined;
  hotspot?: { x: number; y: number } | undefined;
  /** Schema 2.2: the maker record (mk-) of an actor, or of a facility. */
  registry_id?: string | undefined;
  /** Schema 2.2: the place record (pl-) of a facility. */
  place_registry_id?: string | undefined;
  /** Schema 2.2: 'local' for an actor with no maker record, with a registry_reason. */
  registry?: RegistryMarker | undefined;
  registry_reason?: string | undefined;
}
export interface Edge {
  id: string;
  source: string;
  target: string;
  relationship: string;
  claim_ids: string[];
}
export interface Place {
  id: string;
  label: string;
  lat: number;
  lon: number;
  country: string;
  precision: string;
  role: string;
  claim_ids: string[];
  node_ids: string[];
  coordinate_note?: string | undefined;
  /** Schema 2.2: the place record (pl-) this place is. Required unless the place is local. */
  registry_id?: string | undefined;
  /** Schema 2.2: 'local' for a place with no place record, with a registry_reason. */
  registry?: RegistryMarker | undefined;
  registry_reason?: string | undefined;
}
export interface ProcessStep {
  id: string;
  node_id: string;
  order: number;
  title: string;
  summary: string;
  place_id: string | null;
  claim_ids: string[];
}
export interface RouteLeg {
  id: string;
  from_place_id: string;
  to_place_id: string;
  mode: TransportMode;
  node_ids: string[];
  claim_ids: string[];
  tier: Tier;
}
export interface IllustrationPart {
  node_id: string;
  group_id: string;
  explode: { dx: number; dy: number };
}
export interface Illustration {
  asset: string;
  view_box: [number, number];
  parts: IllustrationPart[];
}
export interface Chapter {
  id: string;
  title: string;
  node_ids: string[];
  claim_ids: string[];
}
export interface Gap {
  id: string;
  title: string;
  description: string;
  node_ids: string[];
}
/** The journey's two titles for the steps that have no single part (schema 2.1). */
export interface JourneyTitles {
  explode_title: string;
  overview_title: string;
}

/** A maker record in data/registry/makers.json: a company, a brand or a retailer, by a stable id. */
export interface MakerRecord {
  id: string;
  label: string;
  kind: 'company' | 'brand' | 'retailer';
  aliases: string[];
  country: string | null;
}

/** A place record in data/registry/places.json: one coordinate and precision for each place. */
export interface PlaceRecord {
  id: string;
  label: string;
  lat: number;
  lon: number;
  country: string;
  precision: string;
  coordinate_note: string;
}

/**
 * apps/web/public/products/registry-index.json: for each maker and place id, the sorted ids of the
 * studies that name it.
 */
export interface RegistryIndex {
  makers: Record<string, string[]>;
  places: Record<string, string[]>;
}

/**
 * One product bundle. The four catalog fields and `journey` are required by schema 2.1 (number,
 * category, summary and revised_at) or absent in 2.0; the zod schema and the gate enforce which.
 */
export interface Bundle {
  schema_version: SchemaVersion;
  id: string;
  title: string;
  subtitle: string;
  /** Schema 2.1: the catalog number, a positive integer. Shown as "Field note 001". */
  number?: number | undefined;
  /** Schema 2.1: the kind of object, for example "Footwear". */
  category?: string | undefined;
  /** Schema 2.1: one plain sentence of 20 to 160 characters: the page's standfirst. */
  summary?: string | undefined;
  researched_at: string;
  /** Schema 2.1: the last change to the study, at or after researched_at. */
  revised_at?: string | undefined;
  product_scope: string;
  journey?: JourneyTitles | undefined;
  hero_node_ids: string[];
  illustration: Illustration;
  sources: Source[];
  snapshots: Snapshot[];
  nodes: BundleNode[];
  claims: Claim[];
  edges: Edge[];
  places: Place[];
  processes: ProcessStep[];
  routes: RouteLeg[];
  chapters: Chapter[];
  gaps: Gap[];
}
