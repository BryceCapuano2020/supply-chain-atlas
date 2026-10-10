import { useEffect, useId, useState, type RefObject } from 'react';

import { collectParts, frameFor, type MountedPart } from './placements';
import { sanitizeSvg } from './sanitizeSvg';

import type { Frame } from './frame';
import type { Illustration } from '../../contract/types';

/** The mounted illustration: its parts by group id, and the crop with the parts assembled and exploded. */
export interface ReadyMount {
  status: 'ready';
  parts: ReadonlyMap<string, MountedPart>;
  /** The crop with the parts assembled, and the crop that holds them at the end of their travel. */
  assembled: Frame;
  exploded: Frame;
}

export interface FailedMount {
  status: 'error';
  message: string;
}

export type MountState = (ReadyMount | FailedMount) & { key: string };

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : 'An unknown error occurred.';
}

/**
 * Fetches the illustration, sanitises it, and mounts it into `host` with its ids prefixed. The old
 * illustration is cleared as soon as the URL changes, so it never sits under the skeleton (C15).
 * `retry` fetches it again after a failure. Requests are aborted when the URL changes or the
 * component unmounts.
 */
export function useSvgMount(
  host: RefObject<HTMLElement | null>,
  svgUrl: string,
  illustration: Illustration,
): { state: MountState | null; retry: () => void; key: string } {
  const [viewWidth, viewHeight] = illustration.view_box;
  const [attempt, setAttempt] = useState(0);
  const key = `${svgUrl}#${attempt}`;
  const [state, setState] = useState<MountState | null>(null);
  const idPrefix = `svg${useId().replace(/[^a-zA-Z0-9]/g, '')}-`;

  useEffect(() => {
    const element = host.current;
    element?.replaceChildren();
    const controller = new AbortController();
    fetch(svgUrl, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`The illustration server answered ${response.status}.`);
        }
        return response.text();
      })
      .then((text) => {
        if (controller.signal.aborted || element === null) {
          return;
        }
        const svg = sanitizeSvg(text, idPrefix);
        svg.setAttribute('width', '100%');
        svg.setAttribute('height', '100%');
        svg.setAttribute('focusable', 'false');
        element.replaceChildren(svg);
        const parts = collectParts(svg, idPrefix);
        const full = { x: 0, y: 0, width: viewWidth, height: viewHeight };
        setState({
          key,
          status: 'ready',
          parts,
          assembled: frameFor(illustration, parts, full, false),
          exploded: frameFor(illustration, parts, full, true),
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        element?.replaceChildren();
        setState({ key, status: 'error', message: describeError(error) });
      });
    return () => {
      controller.abort();
    };
  }, [svgUrl, key, host, idPrefix, illustration, viewWidth, viewHeight]);

  return {
    state: state !== null && state.key === key ? state : null,
    retry: () => {
      setAttempt((count) => count + 1);
    },
    key,
  };
}
