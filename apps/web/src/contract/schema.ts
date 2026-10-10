import { z } from 'zod';

import type { Bundle } from './types';

// Zod's JIT parser builds functions with `new Function`, which the CSP in index.html refuses. The
// interpreted path is the same contract, only slower, and bundles are small.
z.config({ jitless: true });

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

/** Same pattern the integrity gate uses for every id and id reference (common.py). */
export const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

function hasControlCharacter(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function isText(value: string): boolean {
  return value.trim().length > 0 && LETTER_OR_DIGIT.test(value);
}

/** http or https, a host, no whitespace or control characters, and no username or password. */
function isSafeHttpUrl(value: string): boolean {
  if (value !== value.trim() || /\s/.test(value) || hasControlCharacter(value)) {
    return false;
  }
  // WHATWG URL accepts https:///path by reading "path" as the host. Require a host in the text.
  if (!/^https?:\/\/[^/?#]+/i.test(value)) {
    return false;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return false;
  }
  // The second test catches an empty userinfo part such as https://@host, which URL hides.
  if (url.username !== '' || url.password !== '' || /^https?:\/\/[^/?#]*@/i.test(value)) {
    return false;
  }
  return url.hostname !== '';
}

function isBareFileName(value: string): boolean {
  return (
    value.length > 0 &&
    value.trim() === value &&
    !value.startsWith('.') &&
    !/[/\\]/.test(value) &&
    !hasControlCharacter(value)
  );
}

const id = z.string().regex(ID_PATTERN, {
  error: 'must be 1 to 128 letters, digits, "_" or "-", starting with a letter or digit',
});
const text = z.string().refine(isText, {
  error: 'must be non-blank text with at least one letter or digit',
});
const quote = z.string().refine((value) => isText(value) && value.replace(/\s/g, '').length >= 4, {
  error: 'must be non-blank text with at least 4 non-whitespace characters',
});
const httpUrl = z.string().refine(isSafeHttpUrl, {
  error: 'must be an exact http or https URL with no username or password',
});
const timestamp = z.iso.datetime({
  offset: true,
  error: 'must be an ISO 8601 timestamp with an offset or Z',
});
const sha256 = z.string().regex(/^[0-9a-f]{64}$/, {
  error: 'must be 64 lowercase hexadecimal characters',
});
const country = z.string().regex(/^[A-Z]{2}$/, {
  error: 'must be an ISO 3166-1 alpha-2 code: two uppercase letters',
});
const latitude = z.number().min(-90).max(90);
const longitude = z.number().min(-180).max(180);
const percent = z.number().min(0).max(100);
const bareAsset = z.string().refine(isBareFileName, {
  error: 'must be a bare file name with no slash, backslash or leading dot',
});

// Schema 2.1 limits. The Python gate (scv_validator/rules_v4.py) and scripts/merge_findings.py hold
// the same numbers. Lengths count code points, which is what Array.from counts.
export const SUMMARY_MIN_CHARS = 20;
export const SUMMARY_MAX_CHARS = 160;
export const CATEGORY_MAX_CHARS = 40;
export const JOURNEY_TITLE_MAX_CHARS = 60;
export const LEAD_CLAIMS_MAX = 3;

function codePoints(value: string): number {
  return Array.from(value).length;
}

/** One line that ends in a full stop, question mark or exclamation mark, with no break inside. */
function isOneSentence(value: string): boolean {
  const body = value.trim();
  if (body.length === 0 || !/[.!?]$/.test(body) || /[\r\n]/.test(value)) {
    return false;
  }
  return !/[.!?]\s+\S/.test(body);
}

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
const ids = z.array(id);
const positiveInt = z.number().int().min(1);
const summaryText = text
  .refine(
    (value) => codePoints(value) >= SUMMARY_MIN_CHARS && codePoints(value) <= SUMMARY_MAX_CHARS,
    {
      error: `must be ${SUMMARY_MIN_CHARS} to ${SUMMARY_MAX_CHARS} characters`,
    },
  )
  .refine(isOneSentence, {
    error:
      'must be exactly one sentence: one line, ending in a full stop, question mark or exclamation mark',
  });
const categoryText = text.refine((value) => codePoints(value) <= CATEGORY_MAX_CHARS, {
  error: `must be at most ${CATEGORY_MAX_CHARS} characters`,
});
const journeyTitle = text.refine((value) => codePoints(value) <= JOURNEY_TITLE_MAX_CHARS, {
  error: `must be at most ${JOURNEY_TITLE_MAX_CHARS} characters`,
});
const leadClaimIds = ids
  .max(LEAD_CLAIMS_MAX, { error: `at most ${LEAD_CLAIMS_MAX} lead claims` })
  .refine((value) => new Set(value).size === value.length, {
    error: 'lead claims may not repeat',
  });

const sourceSchema = z
  .object({
    id,
    title: text,
    publisher: text,
    url: httpUrl.nullable(),
    kind: sourceKind,
    retrieved_at: timestamp,
  })
  .strict();

const snapshotSchema = z
  .object({
    id,
    source_id: id,
    original_url: httpUrl.nullable(),
    capture_method: text,
    retrieved_at: timestamp,
    content: text,
    sha256,
  })
  .strict();

const citationSchema = z
  .object({
    source_id: id,
    snapshot_id: id,
    locator: text,
    quote,
  })
  .strict();

const claimSchema = z
  .object({
    id,
    subject_id: id,
    predicate: text,
    value: text,
    statement: text,
    status: claimStatus,
    scope: claimScope,
    tier,
    citations: z.array(citationSchema),
    premise_claim_ids: ids,
    conflicts_with: ids,
  })
  .strict();

const nodeSchema = z
  .object({
    id,
    label: text,
    kind: nodeKind,
    category: text,
    chain_tier: chainTier,
    claim_ids: ids,
    lead_claim_ids: leadClaimIds.optional(),
    hotspot: z.object({ x: percent, y: percent }).strict().optional(),
  })
  .strict();

const edgeSchema = z
  .object({
    id,
    source: id,
    target: id,
    relationship: text,
    claim_ids: ids,
  })
  .strict();

const placeSchema = z
  .object({
    id,
    label: text,
    lat: latitude,
    lon: longitude,
    country,
    precision: text,
    role: text,
    claim_ids: ids,
    node_ids: ids,
    coordinate_note: text.optional(),
  })
  .strict();

const processSchema = z
  .object({
    id,
    node_id: id,
    order: z.number().int().min(1),
    title: text,
    summary: text,
    place_id: id.nullable(),
    claim_ids: ids,
  })
  .strict();

const routeSchema = z
  .object({
    id,
    from_place_id: id,
    to_place_id: id,
    mode: transportMode,
    node_ids: ids,
    claim_ids: ids,
    tier,
  })
  .strict();

const illustrationPartSchema = z
  .object({
    node_id: id,
    group_id: id,
    explode: z.object({ dx: z.number(), dy: z.number() }).strict(),
  })
  .strict();

const illustrationSchema = z
  .object({
    asset: bareAsset,
    view_box: z.tuple([z.number().positive(), z.number().positive()]),
    parts: z.array(illustrationPartSchema),
  })
  .strict();

const chapterSchema = z
  .object({
    id,
    title: text,
    node_ids: ids,
    claim_ids: ids,
  })
  .strict();

const gapSchema = z
  .object({
    id,
    title: text,
    description: text,
    node_ids: ids,
  })
  .strict();

const journeySchema = z
  .object({
    explode_title: journeyTitle,
    overview_title: journeyTitle,
  })
  .strict();

const V21_FIELDS = ['number', 'category', 'summary', 'revised_at'] as const;

const bundleSchema = z
  .object({
    schema_version: z.enum(['2.0', '2.1']),
    id,
    title: text,
    subtitle: text,
    number: positiveInt.optional(),
    category: categoryText.optional(),
    summary: summaryText.optional(),
    researched_at: timestamp,
    revised_at: timestamp.optional(),
    product_scope: text,
    journey: journeySchema.optional(),
    hero_node_ids: ids,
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
  .strict()
  .superRefine((bundle, context) => {
    // Schema 2.1 requires the catalog fields; schema 2.0 has none of them and no lead claims.
    if (bundle.schema_version === '2.1') {
      for (const field of V21_FIELDS) {
        if (bundle[field] === undefined) {
          context.addIssue({ code: 'custom', path: [field], message: 'is required in schema 2.1' });
        }
      }
      return;
    }
    for (const field of [...V21_FIELDS, 'journey'] as const) {
      if (bundle[field] !== undefined) {
        context.addIssue({
          code: 'custom',
          path: [field],
          message: 'is not part of schema 2.0',
        });
      }
    }
    bundle.nodes.forEach((node, index) => {
      if (node.lead_claim_ids !== undefined) {
        context.addIssue({
          code: 'custom',
          path: ['nodes', index, 'lead_claim_ids'],
          message: 'is not part of schema 2.0',
        });
      }
    });
  });

const indexEntrySchema = z
  .object({
    id,
    title: text,
    subtitle: text,
    number: positiveInt.optional(),
    category: categoryText.optional(),
    summary: summaryText.optional(),
    researched_at: timestamp.optional(),
    revised_at: timestamp.optional(),
  })
  .strict();

const indexSchema = z.array(indexEntrySchema).superRefine((entries, context) => {
  const seen = new Set<string>();
  entries.forEach((entry, index) => {
    if (seen.has(entry.id)) {
      context.addIssue({
        code: 'custom',
        path: [index, 'id'],
        message: `duplicate product id "${entry.id}"`,
      });
    }
    seen.add(entry.id);
  });
});

export type IndexEntry = z.infer<typeof indexEntrySchema>;

/** One item of catalog.json, written by scripts/sync_products.py. Counts are derived from the bundle. */
const catalogCountSchema = z.number().int().min(0);
const catalogEntrySchema = z
  .object({
    id,
    title: text,
    subtitle: text,
    schema_version: z.enum(['2.0', '2.1']),
    number: positiveInt.optional(),
    category: categoryText.optional(),
    summary: summaryText.optional(),
    researched_at: timestamp,
    revised_at: timestamp.optional(),
    counts: z
      .object({
        parts: catalogCountSchema,
        sources: catalogCountSchema,
        cited: catalogCountSchema,
        probable: catalogCountSchema,
        open_questions: catalogCountSchema,
        places: catalogCountSchema,
      })
      .strict(),
    hero_labels: z.array(text),
    illustration_path: z
      .string()
      .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}\/[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/, {
        error: 'must be a product id, a slash and a bare file name',
      }),
  })
  .strict();

export type CatalogEntry = z.infer<typeof catalogEntrySchema>;

const catalogSchema = z.array(catalogEntrySchema).superRefine((entries, context) => {
  const ids = new Set<string>();
  const numbers = new Set<number>();
  entries.forEach((entry, index) => {
    if (ids.has(entry.id)) {
      context.addIssue({
        code: 'custom',
        path: [index, 'id'],
        message: `duplicate id "${entry.id}"`,
      });
    }
    ids.add(entry.id);
    if (entry.number !== undefined) {
      if (numbers.has(entry.number)) {
        context.addIssue({
          code: 'custom',
          path: [index, 'number'],
          message: `catalog number ${entry.number} is used twice`,
        });
      }
      numbers.add(entry.number);
    }
  });
});

/**
 * Compile-time check that the zod schema and the hand-written `Bundle` type describe the same
 * shape, in both directions. Drift in either file makes this line fail tsc.
 */
type Mutual<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Expect<T extends true> = T;
export type SchemaMatchesBundleType = Expect<Mutual<z.infer<typeof bundleSchema>, Bundle>>;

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

export function parseCatalog(input: unknown): CatalogEntry[] {
  const result = catalogSchema.safeParse(input);
  if (!result.success) {
    throw new BundleParseError(toIssues(result.error));
  }
  return result.data;
}
