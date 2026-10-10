import type { IllustrationPart } from '../../contract/types';

/** Time for the whole assembly to travel from assembled to exploded (or back). */
export const EXPLODE_DURATION_MS = 700;

/** Share of the clock one part spends travelling. The rest of the clock staggers the parts. */
const PART_SPAN = 0.55;

/**
 * The explode offsets are drawn at this share of their recorded length. A full-length explosion
 * spreads the parts so far that the exploded drawing fills the plate at about 60% of the assembled
 * drawing's size; at this share the two are close to the same size, and both still fill the plate.
 */
export const EXPLODE_TRAVEL = 0.72;

/** The travel a part makes when exploded, in view box units: its recorded offset, at EXPLODE_TRAVEL. */
export function explodeTravel(part: IllustrationPart): { dx: number; dy: number } {
  return { dx: part.explode.dx * EXPLODE_TRAVEL, dy: part.explode.dy * EXPLODE_TRAVEL };
}

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function easeInOutCubic(value: number): number {
  const t = clamp01(value);
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

function roundCoordinate(value: number): number {
  return Math.round(value * 100) / 100 || 0;
}

/** Displacement of a part at `progress` (0 to 1, before easing), in view box units. */
export function partOffset(part: IllustrationPart, progress: number): { dx: number; dy: number } {
  const eased = easeInOutCubic(progress);
  const travel = explodeTravel(part);
  return { dx: travel.dx * eased, dy: travel.dy * eased };
}

/** SVG transform string that moves a part to its eased position for `progress` (0 to 1). */
export function partTransform(part: IllustrationPart, progress: number): string {
  const { dx, dy } = partOffset(part, progress);
  return `translate(${roundCoordinate(dx)} ${roundCoordinate(dy)})`;
}

/** Local progress of one part on the shared clock (0 to 1) given its stagger offset. */
export function clockProgress(clock: number, offset: number): number {
  return clamp01((clock - offset) / PART_SPAN);
}

/**
 * Stagger offset per part, keyed by group_id. Hero parts leave first, then the parts that
 * travel furthest. Ties fall back to group_id so the order never depends on input order.
 */
export function staggerOffsets(
  parts: readonly IllustrationPart[],
  heroNodeIds: readonly string[],
): Map<string, number> {
  const hero = new Set(heroNodeIds);
  const ranked = [...parts].sort((a, b) => {
    const heroRank = Number(!hero.has(a.node_id)) - Number(!hero.has(b.node_id));
    if (heroRank !== 0) {
      return heroRank;
    }
    const distance =
      Math.hypot(b.explode.dx, b.explode.dy) - Math.hypot(a.explode.dx, a.explode.dy);
    if (distance !== 0) {
      return distance;
    }
    return a.group_id < b.group_id ? -1 : a.group_id > b.group_id ? 1 : 0;
  });
  const staggerWindow = 1 - PART_SPAN;
  const last = ranked.length - 1;
  return new Map(
    ranked.map((part, index) => [part.group_id, last > 0 ? (index / last) * staggerWindow : 0]),
  );
}

/** Moves the shared clock toward `target` by the time that has elapsed, never overshooting. */
export function stepClock(current: number, target: number, elapsedMs: number): number {
  const step = elapsedMs / EXPLODE_DURATION_MS;
  if (current < target) {
    return Math.min(target, current + step);
  }
  return Math.max(target, current - step);
}
