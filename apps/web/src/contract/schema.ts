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
/** The registry ids: a maker (mk-) and a place (pl-), as slugs (registry.py, vocab.py). */
export const MAKER_ID_PATTERN = /^mk-[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const PLACE_ID_PATTERN = /^pl-[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Letters and digits, as the gate counts them: Unicode L or Nd, nothing else.
const LETTER_OR_DIGIT = /[\p{L}\p{Nd}]/u;
// Control, format and line or paragraph separator characters. Whitespace at an edge is a Zs space.
const CONTROL_OR_FORMAT = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const EDGE_SPACE = /^\p{Zs}|\p{Zs}$/u;
const MARKUP = /<[A-Za-z!/?][^<>]*>|&(?:[A-Za-z][A-Za-z0-9]*|#[0-9]+|#[xX][0-9A-Fa-f]+);/;
const WHITESPACE = /[\t\n\v\f\r\p{Zs}\p{Zl}\p{Zp}]/u;
const WHITESPACE_RUNS = /[\t\n\v\f\r\p{Zs}\p{Zl}\p{Zp}]/gu;

/**
 * Display-text limits, in code points, for every text a reader sees (display.py holds the same).
 * The summary, the category and the journey titles have their own length rules (N2, N3, N7).
 */
export const DISPLAY_LIMITS = {
  title: 120,
  subtitle: 160,
  productScope: 400,
  name: 80,
  value: 160,
  statement: 400,
  locator: 160,
  sourceTitle: 160,
  publisher: 120,
  stepTitle: 120,
  stepSummary: 400,
  chapterTitle: 120,
  gapTitle: 80,
  gapDescription: 400,
  note: 400,
} as const;

/** Integer literal, as a bundle writes a catalog number. */
const INTEGER_LITERAL = /^-?\d+$/;

/** A catalog number: an integer from 1 to 9999 (N1). Floats such as 1.0 are rejected by the reader. */
export const NUMBER_MAX = 9999;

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

/** Plain text: no control, format or separator character, no markup, no space at either edge. */
function isPlain(value: string): boolean {
  return !CONTROL_OR_FORMAT.test(value) && !EDGE_SPACE.test(value) && !MARKUP.test(value);
}

function codePoints(value: string): number {
  return Array.from(value).length;
}

/** http or https, a host, no whitespace or control characters, and no username or password. */
function isSafeHttpUrl(value: string): boolean {
  if (value !== value.trim() || WHITESPACE.test(value) || hasControlCharacter(value)) {
    return false;
  }
  if (CONTROL_OR_FORMAT.test(value)) {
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
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value);
}

const id = z.string().regex(ID_PATTERN, {
  error: 'must be 1 to 128 letters, digits, "_" or "-", starting with a letter or digit',
});
const makerId = z.string().regex(MAKER_ID_PATTERN, {
  error: 'must be a maker id: "mk-" and lowercase letters, digits and hyphens',
});
const placeId = z.string().regex(PLACE_ID_PATTERN, {
  error: 'must be a place id: "pl-" and lowercase letters, digits and hyphens',
});
const text = z.string().refine(isText, {
  error: 'must be non-blank text with at least one letter or digit',
});
/** Text a reader sees: non-blank, plain, and within `max` code points when a limit is given. */
function shown(max?: number) {
  return z.string().superRefine((value, context) => {
    if (!isText(value)) {
      context.addIssue({
        code: 'custom',
        message: 'must be non-blank text with at least one letter or digit',
      });
    } else if (!isPlain(value)) {
      context.addIssue({
        code: 'custom',
        message:
          'must be plain text: no control, format or line-separator character, no markup, and no space at either end',
      });
    } else if (max !== undefined && codePoints(value) > max) {
      context.addIssue({ code: 'custom', message: `must be at most ${max} characters` });
    }
  });
}
const quote = z
  .string()
  .refine((value) => isText(value) && value.replace(WHITESPACE_RUNS, '').length >= 4, {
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

// Schema 2.1 limits. The Python gate (scv_validator/vocab.py) and scripts/merge_findings.py hold the
// same numbers. Lengths count code points, which is what Array.from counts.
export const SUMMARY_MIN_CHARS = 20;
export const SUMMARY_MAX_CHARS = 160;
export const CATEGORY_MAX_CHARS = 40;
export const JOURNEY_TITLE_MAX_CHARS = 60;
export const LEAD_CLAIMS_MAX = 3;
/** The disputed values of two conflicting claims (K1), shown side by side. */
export const CONFLICT_VALUE_MAX_CHARS = 80;
/** The longest registry name, label or alias, and the longest note on a registry record. */
export const REGISTRY_NAME_MAX_CHARS = 80;

/**
 * One sentence, under the one-sentence rule (CONTRACT.md, N2): one line, ending in a full stop, no
 * ellipsis, and no sentence break inside. A break is a full stop, question mark or exclamation mark,
 * then optional closing marks, spaces and opening marks, then an uppercase letter. A full stop
 * between two digits and a full stop in a listed abbreviation are not breaks. The Python gate and
 * scripts/merge_findings.py implement the same rule and read the same vectors (tests/vectors).
 */
const CLOSING_MARKS = `"'”’)]`;
const OPENING_MARKS = `"'“‘([`;
const ABBREVIATION = /(?<![A-Za-z])(?:vs\.|No\.|Co\.|Inc\.|Ltd\.|St\.|U\.S\.)/g;
const LINE_BREAKS = /[\r\n\u2028\u2029]/;
const UPPERCASE = /\p{Lu}/u;

function isSpaceUnit(char: string): boolean {
  return char === '\t' || char === '\v' || char === '\f' || /\p{Zs}/u.test(char);
}

function isDigitUnit(char: string | undefined): boolean {
  return char !== undefined && char >= '0' && char <= '9';
}

function breaksSentenceAt(text: string, from: number): boolean {
  let index = from;
  while (index < text.length && CLOSING_MARKS.includes(text.charAt(index))) {
    index += 1;
  }
  while (index < text.length && isSpaceUnit(text.charAt(index))) {
    index += 1;
  }
  while (index < text.length && OPENING_MARKS.includes(text.charAt(index))) {
    index += 1;
  }
  const code = text.codePointAt(index);
  return code !== undefined && UPPERCASE.test(String.fromCodePoint(code));
}

export function isOneSentence(value: string): boolean {
  if (!value.endsWith('.')) {
    return false;
  }
  if (LINE_BREAKS.test(value) || value.includes('...') || value.includes('…')) {
    return false;
  }
  const exempt = new Set<number>();
  for (const match of value.matchAll(ABBREVIATION)) {
    const start = match.index;
    for (let i = start; i < start + match[0].length; i += 1) {
      if (value.charAt(i) === '.') {
        exempt.add(i);
      }
    }
  }
  for (let i = 0; i < value.length; i += 1) {
    const char = value.charAt(i);
    if (char !== '.' && char !== '!' && char !== '?') {
      continue;
    }
    if (exempt.has(i)) {
      continue;
    }
    if (char === '.' && isDigitUnit(value.charAt(i - 1)) && isDigitUnit(value.charAt(i + 1))) {
      continue;
    }
    if (breaksSentenceAt(value, i + 1)) {
      return false;
    }
  }
  return true;
}

const summaryText = shown()
  .refine(
    (value) => codePoints(value) >= SUMMARY_MIN_CHARS && codePoints(value) <= SUMMARY_MAX_CHARS,
    {
      error: `must be ${SUMMARY_MIN_CHARS} to ${SUMMARY_MAX_CHARS} characters`,
    },
  )
  .refine(isOneSentence, {
    error:
      'must be exactly one sentence: one line, ending in a full stop, with no ellipsis and no sentence break inside',
  });
const categoryText = shown().refine((value) => codePoints(value) <= CATEGORY_MAX_CHARS, {
  error: `must be at most ${CATEGORY_MAX_CHARS} characters`,
});
const journeyTitle = shown().refine((value) => codePoints(value) <= JOURNEY_TITLE_MAX_CHARS, {
  error: `must be at most ${JOURNEY_TITLE_MAX_CHARS} characters`,
});
const leadClaimIds = z
  .array(id)
  .max(LEAD_CLAIMS_MAX, { error: `at most ${LEAD_CLAIMS_MAX} lead claims` })
  .refine((value) => new Set(value).size === value.length, {
    error: 'lead claims may not repeat',
  });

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
const registryMarker = z.literal('local', { error: "must be 'local'" });
const ids = z.array(id);
const positiveInt = z
  .number()
  .int()
  .min(1)
  .max(NUMBER_MAX, {
    error: `must be a positive integer, at most ${NUMBER_MAX}`,
  });

const sourceSchema = z
  .object({
    id,
    title: shown(DISPLAY_LIMITS.sourceTitle),
    publisher: shown(DISPLAY_LIMITS.publisher),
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
    locator: shown(DISPLAY_LIMITS.locator),
    quote,
  })
  .strict();

const claimSchema = z
  .object({
    id,
    subject_id: id,
    predicate: shown(DISPLAY_LIMITS.name),
    value: shown(DISPLAY_LIMITS.value),
    statement: shown(DISPLAY_LIMITS.statement),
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
    label: shown(DISPLAY_LIMITS.name),
    kind: nodeKind,
    category: shown(DISPLAY_LIMITS.name),
    chain_tier: chainTier,
    claim_ids: ids,
    lead_claim_ids: leadClaimIds.optional(),
    hotspot: z.object({ x: percent, y: percent }).strict().optional(),
    registry_id: makerId.optional(),
    place_registry_id: placeId.optional(),
    registry: registryMarker.optional(),
    registry_reason: shown(DISPLAY_LIMITS.note).optional(),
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
    label: shown(DISPLAY_LIMITS.name),
    lat: latitude,
    lon: longitude,
    country,
    precision: text,
    role: text,
    claim_ids: ids,
    node_ids: ids,
    coordinate_note: shown(DISPLAY_LIMITS.note).optional(),
    registry_id: placeId.optional(),
    registry: registryMarker.optional(),
    registry_reason: shown(DISPLAY_LIMITS.note).optional(),
  })
  .strict();

const processSchema = z
  .object({
    id,
    node_id: id,
    order: z.number().int().min(1),
    title: shown(DISPLAY_LIMITS.stepTitle),
    summary: shown(DISPLAY_LIMITS.stepSummary),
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
    title: shown(DISPLAY_LIMITS.chapterTitle),
    node_ids: ids,
    claim_ids: ids,
  })
  .strict();

const gapSchema = z
  .object({
    id,
    title: shown(DISPLAY_LIMITS.gapTitle),
    description: shown(DISPLAY_LIMITS.gapDescription),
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
const V22_NODE_FIELDS = [
  'registry_id',
  'place_registry_id',
  'registry',
  'registry_reason',
] as const;
const V22_PLACE_FIELDS = ['registry_id', 'registry', 'registry_reason'] as const;

const bundleSchema = z
  .object({
    schema_version: z.enum(['2.0', '2.1', '2.2']),
    id,
    title: shown(DISPLAY_LIMITS.title),
    subtitle: shown(DISPLAY_LIMITS.subtitle),
    number: positiveInt.optional(),
    category: categoryText.optional(),
    summary: summaryText.optional(),
    researched_at: timestamp,
    revised_at: timestamp.optional(),
    product_scope: shown(DISPLAY_LIMITS.productScope),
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
    // Schema 2.1 and 2.2 require the catalog fields; schema 2.0 has none of them, no lead claims and
    // no registry ids. Schema 2.1 has no registry ids either.
    if (bundle.schema_version !== '2.0') {
      for (const field of V21_FIELDS) {
        if (bundle[field] === undefined) {
          context.addIssue({ code: 'custom', path: [field], message: 'is required in schema 2.1' });
        }
      }
    } else {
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
    }
    if (bundle.schema_version !== '2.2') {
      bundle.nodes.forEach((node, index) => {
        for (const field of V22_NODE_FIELDS) {
          if (node[field] !== undefined) {
            context.addIssue({
              code: 'custom',
              path: ['nodes', index, field],
              message: `is not part of schema ${bundle.schema_version}`,
            });
          }
        }
      });
      bundle.places.forEach((place, index) => {
        for (const field of V22_PLACE_FIELDS) {
          if (place[field] !== undefined) {
            context.addIssue({
              code: 'custom',
              path: ['places', index, field],
              message: `is not part of schema ${bundle.schema_version}`,
            });
          }
        }
      });
    }
  });

const indexEntrySchema = z
  .object({
    id,
    title: shown(DISPLAY_LIMITS.title),
    subtitle: shown(DISPLAY_LIMITS.subtitle),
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
    title: shown(DISPLAY_LIMITS.title),
    subtitle: shown(DISPLAY_LIMITS.subtitle),
    schema_version: z.enum(['2.0', '2.1', '2.2']),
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
        // Schema 2.2 sync: the statements about the object, and the context statements, by tier.
        object_cited: catalogCountSchema.optional(),
        object_probable: catalogCountSchema.optional(),
        context_cited: catalogCountSchema.optional(),
        context_probable: catalogCountSchema.optional(),
      })
      .strict(),
    hero_labels: z.array(shown(DISPLAY_LIMITS.name)),
    illustration_path: z
      .string()
      .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}\/[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/, {
        error: 'must be a product id, a slash and a bare file name',
      }),
    illustration_view_box: z.tuple([z.number().positive(), z.number().positive()]).optional(),
    maker_registry_ids: z.array(makerId).optional(),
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

const makerRecordSchema = z
  .object({
    id: makerId,
    label: shown(REGISTRY_NAME_MAX_CHARS),
    kind: z.enum(['company', 'brand', 'retailer']),
    aliases: z.array(shown(REGISTRY_NAME_MAX_CHARS)).max(8),
    country: country.nullable(),
  })
  .strict();

const placeRecordSchema = z
  .object({
    id: placeId,
    label: shown(REGISTRY_NAME_MAX_CHARS),
    lat: latitude,
    lon: longitude,
    country,
    precision: z.enum(['city', 'district', 'region', 'country']),
    coordinate_note: shown(DISPLAY_LIMITS.note).refine((value) => value.endsWith('.'), {
      error: 'must end with a full stop',
    }),
  })
  .strict();

const registryIndexSchema = z
  .object({
    makers: z.record(makerId, z.array(id)),
    places: z.record(placeId, z.array(id)),
  })
  .strict();

export type RegistryIndexDocument = z.infer<typeof registryIndexSchema>;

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

/**
 * Parses JSON text as the bundle reader does. A catalog number must be written as an integer
 * literal: `1.0` is rejected, because JSON.parse would otherwise turn it into the same value as `1`.
 * Engines that do not expose the source text of a number skip this check; the gate still has it.
 */
export function parseJsonText(text: string): unknown {
  return JSON.parse(text, (key: string, value: unknown, context?: { source?: string }) => {
    if (
      key === 'number' &&
      typeof value === 'number' &&
      context?.source !== undefined &&
      !INTEGER_LITERAL.test(context.source)
    ) {
      throw new SyntaxError(`a catalog number must be an integer, found ${context.source}`);
    }
    if (typeof value === 'string' && hasLoneSurrogate(value)) {
      throw new SyntaxError('text holds a lone surrogate, which the bundle hash cannot encode');
    }
    return value;
  });
}

/** A UTF-16 surrogate without its partner: not Unicode text, and not encodable as UTF-8. */
function hasLoneSurrogate(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) {
        return true;
      }
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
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

/** A maker record from data/registry/makers.json, checked against the registry rules. */
export function parseMakerRecords(input: unknown): z.infer<typeof makerRecordSchema>[] {
  const result = z.array(makerRecordSchema).safeParse(input);
  if (!result.success) {
    throw new BundleParseError(toIssues(result.error));
  }
  return result.data;
}

/** A place record from data/registry/places.json, checked against the registry rules. */
export function parsePlaceRecords(input: unknown): z.infer<typeof placeRecordSchema>[] {
  const result = z.array(placeRecordSchema).safeParse(input);
  if (!result.success) {
    throw new BundleParseError(toIssues(result.error));
  }
  return result.data;
}

/** registry-index.json, written by scripts/sync_products.py. */
export function parseRegistryIndex(input: unknown): RegistryIndexDocument {
  const result = registryIndexSchema.safeParse(input);
  if (!result.success) {
    throw new BundleParseError(toIssues(result.error));
  }
  return result.data;
}
