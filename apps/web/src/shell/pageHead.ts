import { useEffect } from 'react';

/**
 * Keeps the document's title, description and canonical link in step with the page on show. The
 * pre-generated item pages carry the same values in their HTML, which is what link previews and search
 * engines read; this covers the pages reached by moving inside the site.
 */
export function usePageHead(title: string, description: string, path: string): void {
  useEffect(() => {
    document.title = title;
    setMeta('description', description);
    setCanonical(new URL(path, window.location.origin).href);
  }, [title, description, path]);
}

function setMeta(name: string, content: string): void {
  let meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (meta === null) {
    meta = document.createElement('meta');
    meta.name = name;
    document.head.append(meta);
  }
  meta.content = content;
}

function setCanonical(href: string): void {
  let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (link === null) {
    link = document.createElement('link');
    link.rel = 'canonical';
    document.head.append(link);
  }
  link.href = href;
}
