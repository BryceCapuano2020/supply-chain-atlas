// Types for the pure page builders in site-pages.js, so the app and the Node-side tests can import them.
import type { CatalogEntry } from '../src/contract/schema';

export const SITE_NAME: string;
export const HOME_TITLE: string;
export const HOME_DESCRIPTION: string;
export const HOME_STATEMENT: string;
export const NOT_FOUND_TITLE: string;
export const NOT_FOUND_DESCRIPTION: string;
export const SHARE_META_NAME: string;
export const SHARE_WIDTH: number;
export const SHARE_HEIGHT: number;
export const PREBOOT_ID: string;
export const PREBOOT_CSS: string;

export function escapeHtml(text: unknown): string;
export function jsonForScript(value: unknown): string;
export function formatDay(value: string): string;
export function numberLabel(number: number): string;
export function siteUrl(origin: string, base: string, path?: string): string;
export function publishedItems<T extends { number?: number | undefined; id: string }>(
  catalog: readonly T[],
): T[];
export function fieldNoteOf(entry: { number?: number | undefined }): string | null;
export function summaryOf(entry: { summary?: string | undefined; subtitle: string }): string;
export function revisedOf(entry: {
  revised_at?: string | undefined;
  researched_at: string;
}): string;

export interface HeadOptions {
  title: string;
  description: string;
  /** Omitted on a page with no canonical, such as the not-found page. */
  canonical?: string | undefined;
  image: string | null;
  imageAlt?: string;
  noindex?: boolean;
  jsonLd?: unknown;
  shareNames?: readonly string[];
}

export type HeadEntry =
  | { kind: 'title'; text: string }
  | { kind: 'meta'; attr: 'name' | 'property'; key: string; content: string }
  | { kind: 'link'; rel: string; href: string }
  | { kind: 'jsonld'; value: unknown };

export function headEntries(options: HeadOptions): HeadEntry[];
export function headTags(options: HeadOptions): string[];
export function itemJsonLd(
  entry: CatalogEntry,
  options: { canonical: string; dataUrl: string },
): Record<string, unknown>;
export function withPage(template: string, tags: readonly string[], rootHtml?: string): string;
export function itemSkeleton(entry: CatalogEntry, base: string): string;
export function homeSkeleton(catalog: readonly CatalogEntry[], base: string): string;
export function sitemapXml(urls: readonly { loc: string; lastmod?: string }[]): string;
export function robotsTxt(sitemapLocation: string): string;

export interface PageFile {
  path: string;
  content: string;
}
export function pageSet(options: {
  template: string;
  catalog: readonly CatalogEntry[];
  origin: string;
  base: string;
  hasShare?: (name: string) => boolean;
}): PageFile[];
