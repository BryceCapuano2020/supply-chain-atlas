/**
 * The id the arrow keys move to from `current` in a roving group of hotspots, or null when the
 * key does not move focus. Arrow right and down go forward, left and up go back, Home and End go to
 * the ends. Movement stops at the ends rather than wrapping, so the order is always readable.
 */
export function nextRovingId(
  ids: readonly string[],
  current: string | null,
  key: string,
): string | null {
  if (ids.length === 0) {
    return null;
  }
  const at = current === null ? -1 : ids.indexOf(current);
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return ids[Math.min(at + 1, ids.length - 1)] ?? null;
    case 'ArrowLeft':
    case 'ArrowUp':
      return ids[Math.max(at - 1, 0)] ?? null;
    case 'Home':
      return ids[0] ?? null;
    case 'End':
      return ids[ids.length - 1] ?? null;
    default:
      return null;
  }
}
