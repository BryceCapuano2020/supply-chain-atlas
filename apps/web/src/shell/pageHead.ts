import { useEffect } from 'react';

import { headEntries, SHARE_META_NAME } from '../../scripts/site-pages.js';

import type { HeadOptions } from '../../scripts/site-pages';

/**
 * Keeps the document head in step with the page on show, using the builder's own head descriptors
 * (scripts/site-pages.js), so a page moved to inside the site carries the same title, description, canonical
 * link, Open Graph and Twitter tags and JSON-LD as one the build wrote. Crawlers that load a URL fresh read
 * the built file; this covers the reader who moves inside the site.
 */

/** Every element the head builder writes. They are removed and written again on each change. */
const MANAGED = [
  'meta[name="description"]',
  'meta[name="robots"]',
  `meta[name="${SHARE_META_NAME}"]`,
  'meta[name^="twitter:"]',
  'meta[property^="og:"]',
  'link[rel="canonical"]',
  'script[type="application/ld+json"]',
].join(',');

/**
 * The share images the build made, read once from the built page before the first change replaces its
 * head. Read at load, so a later navigation still knows which images exist.
 */
export const builtShareNames: readonly string[] = readShareNames();

function readShareNames(): readonly string[] {
  if (typeof document === 'undefined') {
    return [];
  }
  const content = document.querySelector<HTMLMetaElement>(
    `meta[name="${SHARE_META_NAME}"]`,
  )?.content;
  return content === undefined || content === '' ? [] : content.split(' ');
}

export function usePageHead(page: HeadOptions): void {
  // A string key, so the effect runs when the values change and not on every render.
  const key = JSON.stringify(page);
  useEffect(() => {
    applyHead(JSON.parse(key) as HeadOptions);
  }, [key]);
}

function applyHead(page: HeadOptions): void {
  for (const element of document.head.querySelectorAll(MANAGED)) {
    element.remove();
  }
  for (const entry of headEntries(page)) {
    switch (entry.kind) {
      case 'title':
        document.title = entry.text;
        break;
      case 'meta': {
        const meta = document.createElement('meta');
        meta.setAttribute(entry.attr, entry.key);
        meta.setAttribute('content', entry.content);
        document.head.append(meta);
        break;
      }
      case 'link': {
        const link = document.createElement('link');
        link.rel = entry.rel;
        link.href = entry.href;
        document.head.append(link);
        break;
      }
      case 'jsonld': {
        const script = document.createElement('script');
        script.type = 'application/ld+json';
        script.textContent = JSON.stringify(entry.value);
        document.head.append(script);
        break;
      }
    }
  }
}
