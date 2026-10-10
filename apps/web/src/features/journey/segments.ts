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
