export interface HitCandidate {
  id: string;
  x: number;
  y: number;
  visible: boolean;
}

/** Pointer-to-mark tolerance, in px. */
export const HIT_TOLERANCE_PX = 12;

/**
 * The visible candidate nearest to (x, y), within `tolerance` px, or null. Ties go to the smaller id,
 * so the answer is the same whatever order the candidates come in.
 */
export function hitTest(
  candidates: readonly HitCandidate[],
  x: number,
  y: number,
  tolerance: number = HIT_TOLERANCE_PX,
): string | null {
  let best: { id: string; distance: number } | null = null;
  for (const candidate of candidates) {
    if (!candidate.visible) {
      continue;
    }
    const distance = Math.hypot(candidate.x - x, candidate.y - y);
    if (distance > tolerance) {
      continue;
    }
    if (
      best === null ||
      distance < best.distance ||
      (distance === best.distance && candidate.id < best.id)
    ) {
      best = { id: candidate.id, distance };
    }
  }
  return best?.id ?? null;
}
