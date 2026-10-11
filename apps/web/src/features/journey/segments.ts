import type { JourneyStep } from './buildJourney';

/**
 * One segment of the stepper: the intro (with the exploded view), one traced part (its two beats),
 * or the overview. `steps` are indexes into the journey.
 */
export interface StepSegment {
  key: string;
  label: string;
  steps: number[];
}

/** The stepper's mono label, in px per character at its size and tracking (10 px, .06em). */
export const LABEL_CHAR_PX = 6.6;
/** The 24 px target a tick keeps, in px. */
export const TICK_MIN_PX = 24;
/** The space a segment keeps beside its label, in px. */
const SEGMENT_PAD_PX = 16;

/**
 * The stepper's segments, in journey order. Consecutive steps of one part share a segment, so a
 * part is one labelled segment with its beats as ticks inside it. The label of a part is its name.
 */
export function stepSegments(steps: readonly JourneyStep[]): StepSegment[] {
  const segments: StepSegment[] = [];
  steps.forEach((step, index) => {
    const key =
      step.kind === 'intro' || step.kind === 'explode'
        ? 'intro'
        : step.kind === 'overview'
          ? 'overview'
          : `part-${step.nodeId ?? step.id}`;
    const last = segments[segments.length - 1];
    if (last?.key === key) {
      last.steps.push(index);
      return;
    }
    const label = key === 'intro' ? 'Intro' : key === 'overview' ? 'Overview' : step.title;
    segments.push({ key, label, steps: [index] });
  });
  return segments;
}

/** The segment holding a step index, or -1. */
export function segmentOf(segments: readonly StepSegment[], index: number): number {
  return segments.findIndex((segment) => segment.steps.includes(index));
}

/** The traced parts in the stepper: the segments that are a part, not the intro or the overview. */
export function partSegmentCount(segments: readonly StepSegment[]): number {
  return segments.filter((segment) => segment.key.startsWith('part-')).length;
}

/**
 * The room a segment asks for, in px, as its flex weight. Segments share the row in proportion to their
 * weights, so they always fill the row and never overflow it. An inactive segment asks for its label, or
 * for two ticks. The active segment asks for its beat names side by side, so each has room for its name.
 * `beats` is null for a segment that shows no names.
 */
export function segmentWeight(label: string, beats: readonly string[] | null): number {
  const labelPx = label.length * LABEL_CHAR_PX + SEGMENT_PAD_PX;
  if (beats === null || beats.length === 0) {
    return Math.max(labelPx, 2 * TICK_MIN_PX);
  }
  const widest = Math.max(...beats.map((beat) => beat.length * LABEL_CHAR_PX + SEGMENT_PAD_PX));
  return Math.max(labelPx, beats.length * widest);
}
