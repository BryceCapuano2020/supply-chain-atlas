import { useEffect, useRef } from 'react';

interface Selection {
  part: string | null;
  claim: string | null;
}

/** Read only identifiers present in this study; malformed or stale links never open unrelated data. */
export function readFindingLink(
  search: string,
  parts: readonly string[],
  claims: readonly string[],
): Selection {
  const params = new URLSearchParams(search);
  const part = params.get('part');
  const claim = params.get('claim');
  return {
    part: part !== null && parts.includes(part) ? part : null,
    claim: claim !== null && claims.includes(claim) ? claim : null,
  };
}

/** Restore the chosen part and claim on reload and Back/Forward without adding another history entry. */
export function useFindingLink({
  parts,
  claims,
  enabled,
  onRestore,
}: {
  parts: readonly string[];
  claims: readonly string[];
  enabled: boolean;
  onRestore: (selection: Selection) => void;
}): void {
  const callback = useRef(onRestore);
  useEffect(() => {
    callback.current = onRestore;
  });
  useEffect(() => {
    if (!enabled) return;
    const restore = () => {
      callback.current(readFindingLink(window.location.search, parts, claims));
    };
    restore();
    window.addEventListener('popstate', restore);
    return () => {
      window.removeEventListener('popstate', restore);
    };
  }, [parts, claims, enabled]);
}

/** A manual finding selection is a history entry; section anchors remain ordinary anchors. */
export function pushFindingLink(
  part: string | null,
  claim: string | null = null,
  hash?: string,
): void {
  const url = new URL(window.location.href);
  if (hash !== undefined) url.hash = hash;
  if (part === null) url.searchParams.delete('part');
  else url.searchParams.set('part', part);
  if (claim === null) url.searchParams.delete('claim');
  else url.searchParams.set('claim', claim);
  const next = `${url.pathname}${url.search}${url.hash}`;
  if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
    window.history.pushState(window.history.state, '', next);
  }
}
