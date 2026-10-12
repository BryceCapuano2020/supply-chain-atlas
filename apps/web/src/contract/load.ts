import {
  ID_PATTERN,
  parseBundle,
  parseCatalog,
  parseIndex,
  parseJsonText,
  parseRegistryIndex,
  BundleParseError,
  type CatalogEntry,
  type IndexEntry,
  type RegistryIndexDocument,
} from './schema';

import type { Bundle } from './types';

/**
 * network: the request never completed. not_found: a 404, or a 200 that is not JSON (a static
 * host's fallback page). server: any other HTTP error, with the status. invalid: the JSON does
 * not satisfy the contract or the integrity checks.
 */
export type BundleLoadErrorKind = 'network' | 'not_found' | 'server' | 'invalid';

export class BundleLoadError extends Error {
  readonly kind: BundleLoadErrorKind;
  readonly url: string;
  readonly status: number | undefined;

  constructor(
    kind: BundleLoadErrorKind,
    url: string,
    message: string,
    options?: { cause?: unknown; status?: number },
  ) {
    super(message, options?.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'BundleLoadError';
    this.kind = kind;
    this.url = url;
    this.status = options?.status;
  }
}

/** True when `id` is safe to use as a product folder name and URL segment. */
export function isValidProductId(id: string): boolean {
  return ID_PATTERN.test(id);
}

function productUrl(baseUrl: string, path: string): string {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${base}products/${path}`;
}

function isJsonContentType(contentType: string | null): boolean {
  if (contentType === null) {
    return false;
  }
  const mediaType = contentType.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  return mediaType === 'application/json' || mediaType.endsWith('+json');
}

async function fetchJson(url: string, signal?: AbortSignal): Promise<unknown> {
  let response: Response;
  try {
    response = await (signal === undefined ? fetch(url) : fetch(url, { signal }));
  } catch (cause) {
    if (isAbort(cause)) {
      throw cause;
    }
    throw new BundleLoadError('network', url, `Could not reach ${url}`, { cause });
  }

  if (response.status === 404) {
    throw new BundleLoadError('not_found', url, `Not found: ${url}`, { status: 404 });
  }
  if (!response.ok) {
    throw new BundleLoadError('server', url, `Request failed (${response.status}) for ${url}`, {
      status: response.status,
    });
  }
  // A static host often answers an unknown path with its HTML fallback page and a 200.
  if (!isJsonContentType(response.headers.get('content-type'))) {
    throw new BundleLoadError('not_found', url, `Not found: ${url} returned a non-JSON response`);
  }

  try {
    return parseJsonText(await response.text());
  } catch (cause) {
    if (isAbort(cause)) {
      throw cause;
    }
    throw new BundleLoadError('invalid', url, `Response from ${url} is not valid JSON`, { cause });
  }
}

function isAbort(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError'
  );
}

/** Loads products/index.json. An aborted request rejects with its AbortError, unchanged. */
export async function loadIndex(baseUrl: string, signal?: AbortSignal): Promise<IndexEntry[]> {
  const url = productUrl(baseUrl, 'index.json');
  const json = await fetchJson(url, signal);
  try {
    return parseIndex(json);
  } catch (error) {
    throw invalidFrom(url, error);
  }
}

/**
 * Loads products/registry-index.json: for each maker and place, the studies that name it. A page
 * uses it to say how many studies a maker appears in (studiesForMaker in src/data/registry.ts).
 */
export async function loadRegistryIndex(
  baseUrl: string,
  signal?: AbortSignal,
): Promise<RegistryIndexDocument> {
  const url = productUrl(baseUrl, 'registry-index.json');
  const json = await fetchJson(url, signal);
  try {
    return parseRegistryIndex(json);
  } catch (error) {
    throw invalidFrom(url, error);
  }
}

/**
 * Loads products/catalog.json, the catalogue's list of items with their derived counts. It is generated
 * by scripts/sync_products.py beside the bundles, so it is checked here for shape and unique numbers.
 */
export async function loadCatalog(baseUrl: string, signal?: AbortSignal): Promise<CatalogEntry[]> {
  const url = productUrl(baseUrl, 'catalog.json');
  const json = await fetchJson(url, signal);
  try {
    return parseCatalog(json);
  } catch (error) {
    throw invalidFrom(url, error);
  }
}

/**
 * Loads and checks one product bundle: the schema, then the integrity checks. An id that is not
 * a valid product id is reported as not_found without a request.
 */
export async function loadBundle(
  baseUrl: string,
  id: string,
  signal?: AbortSignal,
): Promise<Bundle> {
  if (!isValidProductId(id)) {
    throw new BundleLoadError('not_found', productUrl(baseUrl, ''), `Not found: product "${id}"`);
  }
  const url = productUrl(baseUrl, `${encodeURIComponent(id)}/bundle.json`);
  // The integrity checker and the bundle are independent downloads. Start both together, but
  // still parse the shape and verify the requested id before running the integrity checks.
  const [json, { validateBundle }] = await Promise.all([
    fetchJson(url, signal),
    import('./validate'),
  ]);
  let bundle: Bundle;
  try {
    bundle = parseBundle(json);
  } catch (error) {
    throw invalidFrom(url, error);
  }
  if (bundle.id !== id) {
    throw new BundleLoadError(
      'invalid',
      url,
      `Bundle at ${url} has id "${bundle.id}", expected "${id}"`,
    );
  }
  // Nothing is returned or drawn from an unchecked study.
  const problems = validateBundle(bundle);
  if (problems.length > 0) {
    throw new BundleLoadError(
      'invalid',
      url,
      `Invalid data from ${url} (${problems.length} problem${problems.length === 1 ? '' : 's'}):\n${problems.map((problem) => `- ${problem}`).join('\n')}`,
    );
  }
  return bundle;
}

function invalidFrom(url: string, error: unknown): BundleLoadError {
  const detail = error instanceof BundleParseError ? error.message : String(error);
  return new BundleLoadError('invalid', url, `Invalid data from ${url}: ${detail}`, {
    cause: error,
  });
}
