import { z } from 'zod';
import type { Bundle } from './types';

export interface BundleIssue {
  path: string;
  message: string;
}

export class BundleParseError extends Error {
  readonly issues: BundleIssue[];

  constructor(issues: BundleIssue[]) {
    const lines = issues.map((issue) => `- ${issue.path || '(root)'}: ${issue.message}`);
    super(
      `Invalid bundle (${issues.length} problem${issues.length === 1 ? '' : 's'}):\n${lines.join('\n')}`,
    );
    this.name = 'BundleParseError';
    this.issues = issues;
  }
}

const str = z.string();
const httpUrl = z.url({ protocol: /^https?$/ });
const tier = z.enum(['cited', 'probable']);
const nodeKind = z.enum(['product', 'component', 'actor', 'facility', 'material']);
const claimStatus = z.enum([
  'documented',
  'manufacturer_claim',
  'inferred',
  'anecdotal',
  'owner_reported',
  'unknown',
  'industry_typical',
]);
const claimScope = z.enum([
  'published_build',
  'company_context',
  'owner_unit',
  'other_units',
  'industry_context',
]);
const sourceKind = z.enum([
  'manufacturer',
  'retailer',
  'government',
  'reportage',
  'regulatory_mirror',
  'owner_anecdote',
  'owner_statement',
  'contractor',
  'industry_reporting',
  'manufacturer_catalog',
  'industry_data',
  'trade_statistics',
  'government_data',
]);
const transportMode = z.enum(['sea', 'air', 'road', 'rail', 'unknown']);
const chainTier = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.null()], {
  error: 'must be 0, 1, 2, 3 or null',
});
const strings = z.array(str);

const sourceSchema = z
  .object({
    id: str,
    title: str,
    publisher: str,
    url: httpUrl.nullable(),
    kind: sourceKind,
    retrieved_at: str,
  })
  .strict();

const snapshotSchema = z
  .object({
    id: str,
    source_id: str,
    original_url: httpUrl.nullable(),
    capture_method: str,
    retrieved_at: str,
    content: str,
    sha256: str,
  })
  .strict();

const citationSchema = z
  .object({
    source_id: str,
    snapshot_id: str,
    locator: str,
    quote: str,
  })
  .strict();

const claimSchema = z
  .object({
    id: str,
    subject_id: str,
    predicate: str,
    value: str,
    statement: str,
    status: claimStatus,
    scope: claimScope,
    tier,
    citations: z.array(citationSchema),
    premise_claim_ids: strings,
    conflicts_with: strings,
  })
  .strict();

const nodeSchema = z
  .object({
    id: str,
    label: str,
    kind: nodeKind,
    category: str,
    chain_tier: chainTier,
    claim_ids: strings,
    hotspot: z.object({ x: z.number(), y: z.number() }).strict().optional(),
  })
  .strict();

const edgeSchema = z
  .object({
    id: str,
    source: str,
    target: str,
    relationship: str,
    claim_ids: strings,
  })
  .strict();

const placeSchema = z
  .object({
    id: str,
    label: str,
    lat: z.number(),
    lon: z.number(),
    country: str,
    precision: str,
    role: str,
    claim_ids: strings,
    node_ids: strings,
    coordinate_note: str.optional(),
  })
  .strict();

const processSchema = z
  .object({
    id: str,
    node_id: str,
    order: z.number(),
    title: str,
    summary: str,
    place_id: str.nullable(),
    claim_ids: strings,
  })
  .strict();

const routeSchema = z
  .object({
    id: str,
    from_place_id: str,
    to_place_id: str,
    mode: transportMode,
    node_ids: strings,
    claim_ids: strings,
    tier,
  })
  .strict();

const illustrationPartSchema = z
  .object({
    node_id: str,
    group_id: str,
    explode: z.object({ dx: z.number(), dy: z.number() }).strict(),
  })
  .strict();

const illustrationSchema = z
  .object({
    asset: str,
    view_box: z.tuple([z.number().positive(), z.number().positive()]),
    parts: z.array(illustrationPartSchema),
  })
  .strict();

const chapterSchema = z
  .object({
    id: str,
    title: str,
    node_ids: strings,
    claim_ids: strings,
  })
  .strict();

const gapSchema = z
  .object({
    id: str,
    title: str,
    description: str,
    node_ids: strings,
  })
  .strict();

export const bundleSchema = z
  .object({
    schema_version: z.literal('2.0'),
    id: str,
    title: str,
    subtitle: str,
    researched_at: str,
    product_scope: str,
    hero_node_ids: strings,
    illustration: illustrationSchema,
    sources: z.array(sourceSchema),
    snapshots: z.array(snapshotSchema),
    nodes: z.array(nodeSchema),
    claims: z.array(claimSchema),
    edges: z.array(edgeSchema),
    places: z.array(placeSchema),
    processes: z.array(processSchema),
    routes: z.array(routeSchema),
    chapters: z.array(chapterSchema),
    gaps: z.array(gapSchema),
  })
  .strict();

export const indexEntrySchema = z
  .object({
    id: str.min(1),
    title: str,
    subtitle: str,
  })
  .strict();

export const indexSchema = z.array(indexEntrySchema);

export type IndexEntry = z.infer<typeof indexEntrySchema>;

function toIssues(error: z.ZodError): BundleIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.map((part) => String(part)).join('.'),
    message: issue.message,
  }));
}

export function parseBundle(input: unknown): Bundle {
  const result = bundleSchema.safeParse(input);
  if (!result.success) {
    throw new BundleParseError(toIssues(result.error));
  }
  return result.data;
}

export function parseIndex(input: unknown): IndexEntry[] {
  const result = indexSchema.safeParse(input);
  if (!result.success) {
    throw new BundleParseError(toIssues(result.error));
  }
  return result.data;
}
