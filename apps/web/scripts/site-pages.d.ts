// Types for the pure page builders in site-pages.js, so the Node-side tests in src/test can import them.
import type { CatalogEntry } from '../src/contract/schema';

export const SITE_NAME: string;
export const HOME_TITLE: string;
export const HOME_DESCRIPTION: string;
export const HOME_STATEMENT: string;
export const SHARE_WIDTH: number;
export const SHARE_HEIGHT: number;
export const PREBOOT_ID: string;
export const PREBOOT_CSS: string;

export function escapeHtml(text: unknown): string;
export function jsonForScript(value: unknown): string;
export function formatDay(value: string): string;
export function numberLabel(number: number): string;
export function siteUrl(origin: string, base: string, path?: string): string;
export function publishedItems<T extends { number?: number; id: string }>(
  catalog: readonly T[],
): T[];
export function fieldNoteOf(entry: { number?: number }): string | null;
export function summaryOf(entry: { summary?: string; subtitle: string }): string;
export function revisedOf(entry: { revised_at?: string; researched_at: string }): string;

export interface HeadOptions {
  title: string;
  description: string;
  canonical: string;
  image: string | null;
  imageAlt?: string;
  noindex?: boolean;
  jsonLd?: unknown;
}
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
