import type { JourneyStep } from './buildJourney';

export interface ReaderPart {
  nodeId: string;
  label: string;
  makerIndex: number;
  materialsIndex: number | null;
}

/** Reader navigation skips the orientation frames while preserving their stable journey IDs. */
export function readerParts(steps: readonly JourneyStep[]): ReaderPart[] {
  const parts = new Map<string, ReaderPart>();
  steps.forEach((step, index) => {
    if ((step.kind !== 'part' && step.kind !== 'materials') || step.nodeId === null) return;
    const part = parts.get(step.nodeId);
    if (step.kind === 'part') {
      parts.set(step.nodeId, {
        nodeId: step.nodeId,
        label: step.title,
        makerIndex: index,
        materialsIndex: part?.materialsIndex ?? null,
      });
    } else if (part !== undefined) {
      part.materialsIndex = index;
    }
  });
  return [...parts.values()];
}

export function readerStops(steps: readonly JourneyStep[]): number[] {
  return readerParts(steps).flatMap((part) =>
    part.materialsIndex === null ? [part.makerIndex] : [part.makerIndex, part.materialsIndex],
  );
}

export function readerPosition(
  steps: readonly JourneyStep[],
  index: number,
): { part: number; total: number } | null {
  const parts = readerParts(steps);
  const nodeId = steps[index]?.nodeId;
  const part = parts.findIndex((item) => item.nodeId === nodeId);
  return part < 0 ? null : { part: part + 1, total: parts.length };
}

export function readerDestination(
  steps: readonly JourneyStep[],
  index: number,
  direction: -1 | 1,
): number | null {
  const stops = readerStops(steps);
  if (stops.length === 0) return null;
  const current = stops.indexOf(index);
  if (current < 0) return direction > 0 ? (stops[0] ?? null) : null;
  return stops[current + direction] ?? null;
}

export function readerDestinationLabel(
  steps: readonly JourneyStep[],
  destination: number | null,
): string {
  const step = destination === null ? undefined : steps[destination];
  if (step === undefined) return 'Build overview';
  const part = readerParts(steps).find((item) => item.nodeId === step.nodeId);
  const isMaterials = step.kind === 'materials';
  return part === undefined ? step.title : isMaterials ? `Materials for ${part.label}` : part.label;
}
