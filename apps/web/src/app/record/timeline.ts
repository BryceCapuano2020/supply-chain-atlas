/**
 * The recording's timeline: one beat after another, each held for as long as its text takes to read. Pure:
 * no clock, no DOM, so a frame is the same whenever it is computed.
 */

/** The shortest a beat is held, in ms. */
export const MIN_BEAT_MS = 3500;
/** The longest a beat is held, in ms. */
export const MAX_BEAT_MS = 9000;
/** The time a reader needs for one character of a beat's text, in ms. */
export const MS_PER_CHAR = 60;
/** The closing card holds after its text, in ms, before the loop starts again. */
export const CLOSING_HOLD_MS = 1200;
/** The fade from the closing card to the title card, in ms. */
export const LOOP_FADE_MS = 400;

export type BeatKind = 'title' | 'explode' | 'who' | 'chain' | 'closing';

export interface TimelineInput {
  id: string;
  kind: BeatKind;
  /** The part the beat is about, or null for a beat about the whole object. */
  partNodeId: string | null;
  /** The text the beat shows, in characters: its statement and what goes with it. */
  textLength: number;
}

/** A beat as the timeline holds it: the beat's own fields, with its start and its duration. */
export type Beat<T extends TimelineInput = TimelineInput> = T & {
  /** When the beat starts, in ms from the start of the timeline. */
  start: number;
  /** How long the beat is shown, in ms, including the closing hold. */
  duration: number;
};

export interface Timeline<T extends TimelineInput = TimelineInput> {
  beats: Beat<T>[];
  /** The end of the closing card, hold included. The loop fades after it. */
  end: number;
}

/** How long a beat is held: its text length at the reading rate, within the minimum and the maximum. */
export function beatDuration(textLength: number): number {
  return Math.min(MAX_BEAT_MS, Math.max(MIN_BEAT_MS, textLength * MS_PER_CHAR));
}

/** Lays the beats end to end. The closing card's hold is part of its own duration. */
export function buildTimeline<T extends TimelineInput>(inputs: readonly T[]): Timeline<T> {
  let start = 0;
  const beats = inputs.map((input) => {
    const hold = input.kind === 'closing' ? CLOSING_HOLD_MS : 0;
    const beat: Beat<T> = { ...input, start, duration: beatDuration(input.textLength) + hold };
    start += beat.duration;
    return beat;
  });
  return { beats, end: start };
}

export interface FrameAt<T extends TimelineInput = TimelineInput> {
  beat: Beat<T>;
  /** The beat's index in the timeline. */
  index: number;
  /** Time into the beat, in ms. */
  local: number;
  /**
   * How much of the frame shows: 1 for a normal frame. During the loop's fade it rises from 0 to 1 as the
   * title card comes in over the paper.
   */
  opacity: number;
}

/**
 * The frame at time `t`. With `loop`, the timeline repeats after its fade; without it, time stops on the
 * closing card. Time before zero is zero.
 */
export function frameAt<T extends TimelineInput>(
  timeline: Timeline<T>,
  t: number,
  loop: boolean,
): FrameAt<T> {
  const beats = timeline.beats;
  const first = beats[0];
  if (first === undefined) {
    throw new Error('a recording has at least one beat');
  }
  if (!loop) {
    const clamped = Math.min(Math.max(0, t), timeline.end - 1);
    return locate(timeline, clamped, 1);
  }
  const period = timeline.end + LOOP_FADE_MS;
  const at = ((Math.max(0, t) % period) + period) % period;
  if (at >= timeline.end) {
    // The fade: the title card comes in over the paper, from the closing card.
    return { beat: first, index: 0, local: 0, opacity: (at - timeline.end) / LOOP_FADE_MS };
  }
  return locate(timeline, at, 1);
}

function locate<T extends TimelineInput>(
  timeline: Timeline<T>,
  at: number,
  opacity: number,
): FrameAt<T> {
  const index = timeline.beats.findIndex(
    (beat) => at >= beat.start && at < beat.start + beat.duration,
  );
  const position = index < 0 ? timeline.beats.length - 1 : index;
  const beat = timeline.beats[position];
  if (beat === undefined) {
    throw new Error('a timeline position names a beat');
  }
  return { beat, index: position, local: at - beat.start, opacity };
}
