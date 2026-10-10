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
  hotspot?: { x: number; y: number } | undefined;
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
export interface Bundle {
  schema_version: '2.0';
  id: string;
  title: string;
  subtitle: string;
  researched_at: string;
  product_scope: string;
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
