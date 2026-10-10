import { useEffect, useId, type RefObject } from 'react';

import { sanitizeSvg } from '../features/illustration';

/**
 * Fetches an illustration, sanitises it with the same rules as the study page, and mounts it into
 * `host`. The host is cleared when the URL changes. A failed illustration leaves the host empty: the
 * plate is decoration, so the row's text still stands alone.
 */
export function useInlineSvg(url: string, host: RefObject<HTMLElement | null>): void {
  const idPrefix = `cat${useId().replace(/[^a-zA-Z0-9]/g, '')}-`;

  useEffect(() => {
    const element = host.current;
    element?.replaceChildren();
    if (element === null) {
      return;
    }
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`The illustration server answered ${response.status}.`);
        }
        return response.text();
      })
      .then((text) => {
        if (controller.signal.aborted) {
          return;
        }
        const svg = sanitizeSvg(text, idPrefix);
        svg.setAttribute('focusable', 'false');
        element.replaceChildren(svg);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          console.error('The catalog illustration could not be drawn', error);
        }
      });
    return () => {
      controller.abort();
    };
  }, [url, host, idPrefix]);
}
