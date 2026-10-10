import { parseBundle, parseIndex, BundleParseError, type IndexEntry } from './schema';
import type { Bundle } from './types';

export type BundleLoadErrorKind = 'network' | 'not_found' | 'invalid';

export class BundleLoadError extends Error {
  readonly kind: BundleLoadErrorKind;
  readonly url: string;

  constructor(
    kind: BundleLoadErrorKind,
    url: string,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'BundleLoadError';
    this.kind = kind;
    this.url = url;
  }
}

function productUrl(baseUrl: string, path: string): string {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${base}products/${path}`;
}

async function fetchJson(url: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url);
  } catch (cause) {
    throw new BundleLoadError('network', url, `Could not reach ${url}`, { cause });
  }

  if (response.status === 404) {
    throw new BundleLoadError('not_found', url, `Not found: ${url}`);
  }
  if (!response.ok) {
    throw new BundleLoadError('network', url, `Request failed (${response.status}) for ${url}`);
  }

  try {
    return await response.json();
  } catch (cause) {
    throw new BundleLoadError('invalid', url, `Response from ${url} is not valid JSON`, { cause });
  }
}

export async function loadIndex(baseUrl: string): Promise<IndexEntry[]> {
  const url = productUrl(baseUrl, 'index.json');
  const json = await fetchJson(url);
  try {
    return parseIndex(json);
  } catch (error) {
    throw invalidFrom(url, error);
  }
}

export async function loadBundle(baseUrl: string, id: string): Promise<Bundle> {
  const url = productUrl(baseUrl, `${encodeURIComponent(id)}/bundle.json`);
  const json = await fetchJson(url);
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
  return bundle;
}

function invalidFrom(url: string, error: unknown): BundleLoadError {
  const detail = error instanceof BundleParseError ? error.message : String(error);
  return new BundleLoadError('invalid', url, `Invalid data from ${url}: ${detail}`, {
    cause: error,
  });
}
