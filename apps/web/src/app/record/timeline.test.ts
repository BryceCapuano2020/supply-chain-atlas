import { describe, expect, it } from 'vitest';

import { readRecordParams } from './params';
import {
  beatDuration,
  buildTimeline,
  CLOSING_HOLD_MS,
  frameAt,
  LOOP_FADE_MS,
  MAX_BEAT_MS,
  MIN_BEAT_MS,
  MS_PER_CHAR,
  type TimelineInput,
} from './timeline';

const BEATS: TimelineInput[] = [
  { id: 'title', kind: 'title', partNodeId: null, textLength: 100 },
  { id: 'explode', kind: 'explode', partNodeId: null, textLength: 20 },
  { id: 'who', kind: 'who', partNodeId: 'frame', textLength: 300 },
  { id: 'closing', kind: 'closing', partNodeId: null, textLength: 200 },
];

describe('beatDuration', () => {
  it('reads a beat at 60 ms a character, between 3.5 s and 9 s', () => {
    expect(MS_PER_CHAR).toBe(60);
    expect(beatDuration(10)).toBe(MIN_BEAT_MS);
    expect(beatDuration(100)).toBe(6000);
    expect(beatDuration(1000)).toBe(MAX_BEAT_MS);
    expect(MIN_BEAT_MS).toBe(3500);
    expect(MAX_BEAT_MS).toBe(9000);
  });
});

describe('buildTimeline', () => {
  it('lays the beats end to end, from zero, in the order given', () => {
    const timeline = buildTimeline(BEATS);
    expect(timeline.beats.map((beat) => beat.id)).toEqual(['title', 'explode', 'who', 'closing']);
    expect(timeline.beats.map((beat) => beat.start)).toEqual([0, 6000, 9500, 18500]);
    expect(timeline.beats.map((beat) => beat.duration)).toEqual([
      6000,
      MIN_BEAT_MS,
      MAX_BEAT_MS,
      beatDuration(200) + CLOSING_HOLD_MS,
    ]);
    expect(timeline.end).toBe(18500 + beatDuration(200) + CLOSING_HOLD_MS);
  });

  it('holds the closing card for 1.2 s after its text', () => {
    const closing = buildTimeline([{ id: 'c', kind: 'closing', partNodeId: null, textLength: 0 }])
      .beats[0];
    expect(closing?.duration).toBe(MIN_BEAT_MS + CLOSING_HOLD_MS);
    expect(CLOSING_HOLD_MS).toBe(1200);
  });
});

describe('frameAt', () => {
  const timeline = buildTimeline(BEATS);

  it('finds the beat a time falls in, with the time into it', () => {
    const at = frameAt(timeline, 7000, true);
    expect(at.beat.id).toBe('explode');
    expect(at.local).toBe(1000);
    expect(at.opacity).toBe(1);
  });

  it('starts each beat exactly at its boundary', () => {
    expect(frameAt(timeline, 6000, true).beat.id).toBe('explode');
    expect(frameAt(timeline, 9500, true).beat.id).toBe('who');
    expect(frameAt(timeline, 0, true).beat.id).toBe('title');
  });

  it('loops: after the closing card and its fade, the title card comes back at zero', () => {
    const period = timeline.end + LOOP_FADE_MS;
    expect(frameAt(timeline, period, true).beat.id).toBe('title');
    expect(frameAt(timeline, period, true).local).toBe(0);
    expect(frameAt(timeline, period + 7000, true).beat.id).toBe('explode');
  });

  it('fades the title card in over the paper for LOOP_FADE_MS after the closing card', () => {
    const half = timeline.end + LOOP_FADE_MS / 2;
    const fade = frameAt(timeline, half, true);
    expect(fade.beat.id).toBe('title');
    expect(fade.opacity).toBeCloseTo(0.5, 6);
    expect(frameAt(timeline, timeline.end, true).opacity).toBe(0);
  });

  it('stops on the closing card when the loop is off', () => {
    const last = frameAt(timeline, timeline.end, false);
    expect(last.beat.id).toBe('closing');
    expect(last.opacity).toBe(1);
  });

  it('treats a time before zero as zero', () => {
    expect(frameAt(timeline, -500, true).beat.id).toBe('title');
  });
});

describe('readRecordParams', () => {
  it('defaults to 16 by 9, live, looping', () => {
    expect(readRecordParams('?record=1')).toEqual({
      aspect: '16x9',
      t: null,
      loop: true,
      capture: false,
    });
  });

  it('reads the aspect, a frozen time and the loop switch', () => {
    expect(readRecordParams('?record=1&aspect=4x5&t=2500&loop=0')).toEqual({
      aspect: '4x5',
      t: 2500,
      loop: false,
      capture: false,
    });
  });

  it('hides preview chrome only for an explicit capture request', () => {
    expect(readRecordParams('?record=1&capture=1')).toMatchObject({ capture: true });
  });

  it('ignores a nonsense time and a nonsense aspect', () => {
    expect(readRecordParams('?t=-4&aspect=square')).toEqual({
      aspect: '16x9',
      t: null,
      loop: true,
      capture: false,
    });
    expect(readRecordParams('?t=soon')).toMatchObject({ t: null });
  });
});
